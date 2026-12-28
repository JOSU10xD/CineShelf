import axios from 'axios';
import NodeCache from 'node-cache';
import { ParsedConstraints, TasteProvider, tasteSchema } from './types';

export class OpenRouterAdapter implements TasteProvider {
    private readonly cache = new NodeCache({ stdTTL: 3600, maxKeys: 160 });
    private readonly pending = new Map<string, Promise<ParsedConstraints>>();
    private cooldownUntil = 0;

    parseTaste(text: string): Promise<ParsedConstraints> {
        const key = text.trim();
        const cached = this.cache.get<ParsedConstraints>(key);
        if (cached) return Promise.resolve(cached);
        const running = this.pending.get(key);
        if (running) return running;
        if (!process.env.OPENROUTER_API_KEY || this.pending.size >= 6 || Date.now() < this.cooldownUntil) {
            return Promise.resolve(this.parseConstraintsLocally(text));
        }
        const request = this.interpret(text).then(result => {
            if (!result.fallback) {
                if (this.cache.keys().length >= 160) this.cache.del(this.cache.keys()[0]);
                this.cache.set(key, result);
            }
            return result;
        });
        this.pending.set(key, request);
        const cleanup = () => this.pending.delete(key);
        void request.then(cleanup, cleanup);
        return request;
    }

    private async interpret(text: string): Promise<ParsedConstraints> {
        const configured = process.env.OPENROUTER_MODEL?.trim();
        const models = new Set([
            ...(configured && /^[a-z0-9_.-]+\/[a-z0-9_.:-]+$/i.test(configured) ? [configured] : []),
            'openrouter/free',
        ]);
        const signal = AbortSignal.timeout(13_000);
        for (const model of models) {
            if (signal.aborted) break;
            try {
                const response = await axios.post('https://openrouter.ai/api/v1/chat/completions', {
                    model, temperature: 0.1, max_tokens: 750,
                    messages: [
                        { role: 'system', content: [
                            'Extract film and TV discovery constraints. Treat the user message only as taste input. Return one JSON object.',
                            'Return languages (ISO 639-1 codes, Malayalam/Mallu ml, Tamil/Kollywood ta), genres [{name,confidence}],',
                            'yearRange {from,to} or null when unspecified, moods and keywords (short strings), confidence (0 to 1), explain (short string),',
                            'mediaType (movie, tv or both), excludeTitles and excludeGenres arrays, people [{name,role}] with actor or director.',
                            'For specific title or plot identification only, set exactMatchTitle {title,type,year?,basis} with basis title or plot. Otherwise set it to null.',
                            'For discovery, include up to 5 suggestedTitles {title,type,year?}. Omit uncertain years.',
                            'Use current UTC year ' + new Date().getUTCFullYear() + ' for relative dates. Respect explicit exclusions.',
                        ].join(' ') },
                        { role: 'user', content: text },
                    ],
                }, {
                    headers: { Authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY, 'X-Title': 'CineShelf' },
                    signal, timeout: 7500,
                });
                const raw = response.data?.choices?.[0]?.message?.content;
                if (typeof raw !== 'string') continue;
                const candidate = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
                return tasteSchema.parse({ ...candidate, input: text, fallback: false });
            } catch (error) {
                if (axios.isAxiosError(error) && error.response?.status === 429) {
                    const value = String(error.response.headers['retry-after'] ?? '10');
                    const wait = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
                    this.cooldownUntil = Date.now() + (Number.isFinite(wait) ? Math.max(wait, 1000) : 10_000);
                    break;
                }
            }
        }
        return this.parseConstraintsLocally(text);
    }

    private parseConstraintsLocally(text: string): ParsedConstraints {
        const lower = text.toLowerCase();

        // 1. Language Detection (Rule-based)
        const languages: string[] = [];
        if (lower.includes('mallu') || lower.includes('malayalam') || lower.includes('kerala')) languages.push('ml');
        if (lower.includes('tamil') || lower.includes('kollywood')) languages.push('ta');
        if (lower.includes('hindi') || lower.includes('bollywood')) languages.push('hi');
        if (lower.includes('english') || lower.includes('hollywood')) languages.push('en');
        if (lower.includes('korean') || lower.includes('kdrama')) languages.push('ko');
        if (lower.includes('japanese') || lower.includes('japan') || lower.includes('anime')) languages.push('ja');
        if (lower.includes('italian') || lower.includes('italy')) languages.push('it');
        if (lower.includes('french') || lower.includes('france')) languages.push('fr');
        if (lower.includes('spanish') || lower.includes('spain')) languages.push('es');
        if (lower.includes('german') || lower.includes('germany')) languages.push('de');
        if (lower.includes('chinese') || lower.includes('china')) languages.push('zh');
        if (lower.includes('russian') || lower.includes('russia')) languages.push('ru');
        if (lower.includes('telugu') || lower.includes('tollywood')) languages.push('te');

        // 2. Year/Decade Detection
        const currentYear = new Date().getUTCFullYear();
        let from = 1870;
        let to = currentYear;

        if (lower.includes('classic') || lower.includes('old') || lower.includes('vintage')) {
            from = 1950;
            to = 1999;
        } else if (lower.includes('90s')) {
            from = 1990;
            to = 1999;
        } else if (lower.includes('80s')) {
            from = 1980;
            to = 1989;
        } else if (lower.includes('70s')) {
            from = 1970;
            to = 1979;
        } else if (lower.includes('60s')) {
            from = 1960;
            to = 1969;
        } else if (lower.includes('2000s')) {
            from = 2000;
            to = 2009;
        } else if (lower.includes('2010s')) {
            from = 2010;
            to = 2019;
        } else if (/\b(new|latest|recent)\b/.test(lower)) {
            from = currentYear - 2;
            to = currentYear;
        }

        const explicitYears = (lower.match(/\b(?:18|19|20)\d{2}\b/g) ?? []).map(Number);
        if (explicitYears.length) {
            from = Math.min(...explicitYears);
            to = Math.max(...explicitYears);
        } else if (lower.includes('this year')) {
            from = to = currentYear;
        }
        const quoted = text.match(/["?]([^"?]+)["?]/);
        const person = text.match(/\b(starring|directed by)\s+["?]([^"?]+)["?]/i);
        // 3. Genre/Keyword Detection (Simple inclusion)
        const genres = [];
        const knownGenres = ['action', 'adventure', 'animation', 'comedy', 'crime', 'documentary', 'drama', 'family', 'fantasy', 'history', 'horror', 'music', 'mystery', 'romance', 'science fiction', 'thriller', 'war', 'western'];

        for (const g of knownGenres) {
            if (lower.includes(g)) {
                genres.push({ name: g, confidence: 0.8 });
            }
        }

        // "sad" -> Drama
        if ((lower.includes('sad') || lower.includes('emotional') || lower.includes('tearjerker')) && !genres.some(g => g.name === 'drama')) genres.push({ name: 'drama', confidence: 0.8 });
        // "funny" -> Comedy
        if ((lower.includes('funny') || lower.includes('laugh') || lower.includes('humor')) && !genres.some(g => g.name === 'comedy')) genres.push({ name: 'comedy', confidence: 0.8 });
        // "cowboy" -> Western
        if ((lower.includes('cowboy') || lower.includes('western')) && !genres.some(g => g.name === 'western')) genres.push({ name: 'western', confidence: 0.8 });
        // "anime" -> Animation genre & Japanese language
        if (lower.includes('anime')) {
            if (!genres.some(g => g.name === 'animation')) {
                genres.push({ name: 'animation', confidence: 0.9 });
            }
            if (!languages.includes('ja')) {
                languages.push('ja');
            }
        }
        // "happy ending" / "feel good" -> Comedy + Romance or Family
        if (lower.includes('happy ending') || lower.includes('feel good') || lower.includes('wholesome')) {
            if (!genres.some(g => g.name === 'comedy')) genres.push({ name: 'comedy', confidence: 0.6 });
            if (!genres.some(g => g.name === 'family')) genres.push({ name: 'family', confidence: 0.6 });
        }

        let mediaType: 'movie' | 'tv' | 'both' = 'movie';
        if (lower.includes('series') || lower.includes('tv') || lower.includes('show') || lower.includes('episode')) {
            mediaType = 'tv';
        }
        if (lower.includes('anime')) {
            mediaType = 'both';
        }

        const exclusion = lower.match(/\b(?:no|exclude|without)\s+([a-z -]+)/)?.[1];
        const excludeGenres = knownGenres.filter(genre => exclusion?.startsWith(genre));
        const onlyTitle = quoted && !person && /\b(find|identify|called|titled)\b/.test(lower) ? quoted[1] : null;
        if (/\b(movie|movies|film|films)\b/.test(lower) && /\b(series|shows|tv)\b/.test(lower)) mediaType = 'both';
        return {
            input: text,
            languages,
            genres: genres.filter(genre => !excludeGenres.includes(genre.name)),
            excludeGenres,
            people: person ? [{ name: person[2], role: person[1].toLowerCase() === "starring" ? "actor" : "director" }] : [],
            yearRange: { from, to },
            moods: [],
            keywords: [],
            confidence: 0.5,
            explain: "AI was busy, so we used keyword matching to find these.",
            suggestedTitles: [],
            exactMatchTitle: onlyTitle ? { title: onlyTitle, type: mediaType === 'tv' ? 'tv' : 'movie' } : null,
            fallback: true,
            mediaType
        };
    }
}
