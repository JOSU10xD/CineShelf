import axios from 'axios';
import NodeCache from 'node-cache';
import { ParsedConstraints, TasteDiagnostics, TasteIntent, TasteProvider, tasteSchema } from './types';

const STOPWORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
    'which', 'that', 'who', 'whom', 'whose', 'where', 'when', 'what', 'why', 'how',
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'do', 'does', 'did',
    'he', 'she', 'it', 'they', 'we', 'you', 'i', 'him', 'her', 'his', 'their', 'our', 'my',
    'movie', 'movies', 'film', 'films', 'series', 'show', 'shows', 'tv', 'episode', 'episodes',
    'looking', 'find', 'identify', 'name', 'called', 'titled', 'something', 'like', 'similar',
    'about', 'into', 'earlier', 'later', 'goes', 'went', 'gets', 'gives', 'gave', 'saves', 'saved',
    'tries', 'tried', 'wants', 'wanted', 'needs', 'needed', 'makes', 'made', 'takes', 'took',
]);

function extractJsonObject(raw: string): unknown {
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    try {
        return JSON.parse(cleaned);
    } catch {
        const start = cleaned.indexOf('{');
        const end = cleaned.lastIndexOf('}');
        if (start >= 0 && end > start) {
            return JSON.parse(cleaned.slice(start, end + 1));
        }
        throw new SyntaxError('No JSON object found in model output');
    }
}

export function extractPlotKeywords(text: string): string[] {
    const tokens = text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .map(t => t.trim())
        .filter(t => t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
    return [...new Set(tokens)].slice(0, 12);
}

export function inferLocalIntent(text: string, hasPersonOrTitle: boolean, hasGenresOrFilters: boolean): TasteIntent {
    const lower = text.toLowerCase();
    if (/\b(similar to|movies like|films like|shows like|like\s+[a-z0-9]+\s+but)\b/.test(lower)) {
        return 'similar';
    }
    if (hasPersonOrTitle) return 'person_or_title';
    const hasExplicitPlotCue = /\b(in which|where a|where an|where the|about a|about an|(?:movie|film|series|show)\s+(?:about|where|in which)|plot|story where|saves|formula|universe|remember a movie|what movie|which movie|turns into|stuck in)\b/.test(lower);
    if (hasExplicitPlotCue || (!hasGenresOrFilters && extractPlotKeywords(text).length >= 4)) {
        return 'plot_identification';
    }
    if (hasGenresOrFilters) return 'filtered_discovery';
    return 'discovery';
}

const DEFAULT_PRIMARY_FREE_MODEL = 'particle-ai/particle-1:free';
const DEFAULT_FALLBACK_FREE_MODELS = [
    'nvidia/nemotron-3.5-lightning:free',
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
];
const NO_JSON_FORMAT_MODELS = new Set(['openrouter/free', 'nvidia/nemotron-3.5-lightning:free']);

export function isFreeOpenRouterModel(model: string): boolean {
    return model === 'openrouter/free' || model.endsWith(':free');
}

export function resolveFreeModelChain(): string[] {
    const primary = process.env.OPENROUTER_MODEL?.trim();
    const fallbacks = (process.env.OPENROUTER_FALLBACK_MODELS ?? '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
    const configured = [
        ...(primary ? [primary] : [DEFAULT_PRIMARY_FREE_MODEL]),
        ...(fallbacks.length ? fallbacks : DEFAULT_FALLBACK_FREE_MODELS),
    ];
    return [...new Set(configured.filter(m => /^[a-z0-9_.-]+\/[a-z0-9_.:-]+$/i.test(m) && isFreeOpenRouterModel(m)))];
}

export function isAccountWideRateLimit(
    status: number | undefined,
    headers: Record<string, unknown> | undefined,
    rawBody: string,
): boolean {
    if (status === 402) return true;
    if (status !== 429) return false;
    const lower = rawBody.toLowerCase();
    if (
        lower.includes('free-models-per-day') ||
        lower.includes('daily limit') ||
        lower.includes('quota') ||
        lower.includes('insufficient') ||
        lower.includes('exceeded your current')
    ) {
        return true;
    }
    const isUpstreamProviderLimit = lower.includes('provider returned error') || lower.includes('upstream');
    const remaining = headers?.['x-ratelimit-remaining'];
    return !isUpstreamProviderLimit && (remaining === '0' || remaining === 0);
}

export function sanitizeCandidatePayload(candidate: unknown): Record<string, unknown> {
    if (!candidate || typeof candidate !== 'object') return {};
    const record = { ...(candidate as Record<string, unknown>) };
    if (Array.isArray(record.people)) {
        const validPeople = record.people.filter(
            (p): p is { name: string; role: 'actor' | 'director' } =>
                Boolean(p) &&
                typeof p === 'object' &&
                typeof (p as { name?: unknown }).name === 'string' &&
                ((p as { role?: unknown }).role === 'actor' || (p as { role?: unknown }).role === 'director'),
        );
        if (validPeople.length) record.people = validPeople.slice(0, 3);
        else delete record.people;
    }
    return record;
}

export class OpenRouterAdapter implements TasteProvider {
    private readonly cache = new NodeCache({ stdTTL: 3600, maxKeys: 160 });
    private readonly pending = new Map<string, Promise<ParsedConstraints>>();
    private cooldownUntil = 0;

    parseTaste(text: string): Promise<ParsedConstraints> {
        const key = text.trim();
        const cached = this.cache.get<ParsedConstraints>(key);
        if (cached && !cached.fallback) return Promise.resolve(cached);
        const running = this.pending.get(key);
        if (running) return running;
        if (!process.env.OPENROUTER_API_KEY) {
            return Promise.resolve(this.parseConstraintsLocally(text, 'missing_key', 0));
        }
        if (this.pending.size >= 6 || Date.now() < this.cooldownUntil) {
            return Promise.resolve(this.parseConstraintsLocally(text, 'rate_limit', 0));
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
        const startedAt = Date.now();
        const models = resolveFreeModelChain();
        const deadline = AbortSignal.timeout(18_000);
        let failureCategory: TasteDiagnostics['failureCategory'] = 'provider_unavailable';
        let lastModel = models[0] ?? DEFAULT_PRIMARY_FREE_MODEL;
        let allRateLimited = true;

        const systemPrompt = [
            'You are a cinema metadata & plot-identification parser for CineShelf. Treat user message strictly as taste/query input and return ONE valid JSON object.',
            'Classify intent as one of: "plot_identification" (describing a movie/series plot, scene, or premise without naming it), "person_or_title" (asking for a named title, actor, or director), "similar" (asking for titles similar to X), "filtered_discovery" (genre/language/year/exclusion filters), or "discovery" (broad mood/vibe).',
            'Fields:',
            '- intent: one of the 5 values above.',
            '- languages: ISO 639-1 2-letter codes (e.g. Malayalam/Mallu="ml", Tamil/Kollywood="ta", Hindi="hi", Korean="ko", Japanese="ja").',
            '- genres: [{name, confidence}] using standard TMDb names ("Science Fiction" for sci-fi).',
            '- yearRange: {from, to} or null when unspecified. Use current UTC year ' + new Date().getUTCFullYear() + ' for relative dates.',
            '- moods: short mood strings; keywords: up to 12 concrete plot entities/clues (nouns/verbs, e.g. "space", "father", "daughter", "gravity", "time").',
            '- mediaType: "movie", "tv", or "both".',
            '- excludeTitles: string[], excludeGenres: string[], people: real-world actors/directors only [{name, role: "actor"|"director"}] (never fictional characters or professions).',
            '- exactMatchTitle: for plot_identification or specific named title, set {title, type: "movie"|"tv", year?, basis: "plot"|"title"} to your STRONGEST single candidate (omit uncertain years). Otherwise null.',
            '- suggestedTitles: array of up to 5 plausible {title, type, year?} candidates ordered from strongest to weakest (alternatives for plot_identification, or curated picks for discovery/similar).',
            '- confidence: 0..1; explain: concise 1-sentence rationale.',
        ].join(' ');

        for (const model of models) {
            if (deadline.aborted) {
                failureCategory = 'timeout';
                break;
            }
            lastModel = model;
            let useJsonFormat = !NO_JSON_FORMAT_MODELS.has(model);
            let useReasoningDisable = true;

            for (let attempt = 0; attempt < 2; attempt++) {
                if (deadline.aborted) {
                    failureCategory = 'timeout';
                    break;
                }
                try {
                    const body: Record<string, unknown> = {
                        model,
                        temperature: 0.1,
                        max_tokens: 700,
                        messages: [
                            { role: 'system', content: systemPrompt },
                            { role: 'user', content: text },
                        ],
                    };
                    if (useReasoningDisable) body.reasoning = { enabled: false };
                    if (useJsonFormat) body.response_format = { type: 'json_object' };

                    const response = await axios.post('https://openrouter.ai/api/v1/chat/completions', body, {
                        headers: { Authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY, 'X-Title': 'CineShelf' },
                        signal: deadline,
                        timeout: 8500,
                    });
                    const raw = response.data?.choices?.[0]?.message?.content;
                    if (typeof raw !== 'string' || !raw.trim()) {
                        failureCategory = 'invalid_json';
                        allRateLimited = false;
                        break;
                    }
                    let candidate: unknown;
                    try {
                        candidate = extractJsonObject(raw);
                    } catch {
                        failureCategory = 'invalid_json';
                        allRateLimited = false;
                        break;
                    }
                    const sanitized = sanitizeCandidatePayload(candidate);
                    const parsed = tasteSchema.safeParse({ ...sanitized, input: text, fallback: false });
                    if (!parsed.success) {
                        failureCategory = 'schema_error';
                        allRateLimited = false;
                        break;
                    }
                    const hasStrong = Boolean(parsed.data.exactMatchTitle || parsed.data.suggestedTitles?.length);
                    return {
                        ...parsed.data,
                        diagnostics: {
                            provider: 'openrouter',
                            model: typeof response.data?.model === 'string' ? response.data.model : model,
                            durationMs: Date.now() - startedAt,
                            fallbackUsed: false,
                            strongCandidateFound: hasStrong,
                        },
                    };
                } catch (error) {
                    if (axios.isAxiosError(error)) {
                        const status = error.response?.status;
                        const msg = JSON.stringify(error.response?.data ?? '').toLowerCase();
                        if (status === 400 && useJsonFormat && (msg.includes('response_format') || msg.includes('json_object'))) {
                            useJsonFormat = false;
                            continue;
                        }
                        if (status === 400 && useReasoningDisable && msg.includes('reasoning')) {
                            useReasoningDisable = false;
                            continue;
                        }
                        if (status === 429 || status === 402) {
                            failureCategory = 'rate_limit';
                            const value = String(error.response?.headers['retry-after'] ?? '15');
                            const wait = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
                            const cooldownMs = Number.isFinite(wait) ? Math.max(wait, 1000) : 15_000;
                            if (isAccountWideRateLimit(status, error.response?.headers as Record<string, unknown>, msg)) {
                                this.cooldownUntil = Date.now() + Math.max(cooldownMs, 60_000);
                                return this.parseConstraintsLocally(text, failureCategory, Date.now() - startedAt, lastModel);
                            }
                            if (model === models[models.length - 1] && allRateLimited) {
                                this.cooldownUntil = Date.now() + cooldownMs;
                            }
                            break;
                        }
                        allRateLimited = false;
                        if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || deadline.aborted) {
                            failureCategory = 'timeout';
                            break;
                        }
                        if (status && status >= 500) {
                            failureCategory = 'provider_unavailable';
                            break;
                        }
                    }
                    allRateLimited = false;
                    failureCategory = deadline.aborted ? 'timeout' : 'provider_unavailable';
                    break;
                }
            }
        }
        return this.parseConstraintsLocally(text, failureCategory, Date.now() - startedAt, lastModel);
    }

    private parseConstraintsLocally(
        text: string,
        failureCategory?: TasteDiagnostics['failureCategory'],
        durationMs = 0,
        model?: string,
    ): ParsedConstraints {
        const lower = text.toLowerCase();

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
        if (lower.includes('kannada') || lower.includes('sandalwood')) languages.push('kn');
        if (lower.includes('marathi')) languages.push('mr');
        if (lower.includes('bengali')) languages.push('bn');
        if (lower.includes('punjabi')) languages.push('pa');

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

        const quoted = text.match(/["“]([^"”]+)["”]/);
        const person = text.match(/\b(starring|directed by)\s+["“]?([a-z .'-]{2,48})["”]?/i);

        const genres: { name: string; confidence: number }[] = [];
        const toTitleGenre = (name: string) => name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        const addGenre = (name: string, confidence = 0.8) => {
            const titled = toTitleGenre(name);
            if (!genres.some(g => g.name === titled)) genres.push({ name: titled, confidence });
        };

        const knownGenres = [
            'action', 'adventure', 'animation', 'comedy', 'crime', 'documentary', 'drama',
            'family', 'fantasy', 'history', 'horror', 'music', 'mystery', 'romance',
            'science fiction', 'thriller', 'war', 'western',
        ];

        for (const g of knownGenres) {
            if (lower.includes(g)) addGenre(g, 0.85);
        }
        if (/\b(sci[\s-]?fi|scifi)\b/.test(lower)) addGenre('science fiction', 0.9);
        if (/\b(rom[\s-]?com|romcom)\b/.test(lower)) { addGenre('romance', 0.85); addGenre('comedy', 0.85); }
        if (/\bmusical\b/.test(lower)) addGenre('music', 0.85);
        if (/\banimated\b/.test(lower)) addGenre('animation', 0.85);
        if (/\bthrillers\b/.test(lower)) addGenre('thriller', 0.85);
        if (/\bcomedies\b/.test(lower)) addGenre('comedy', 0.85);
        if (/\bhorrors\b/.test(lower)) addGenre('horror', 0.85);
        if (/\bdramas\b/.test(lower)) addGenre('drama', 0.85);
        if (/\bmysteries\b/.test(lower)) addGenre('mystery', 0.85);
        if ((lower.includes('sad') || lower.includes('emotional') || lower.includes('tearjerker')) && !genres.some(g => g.name === 'drama')) {
            addGenre('drama', 0.8);
        }
        if ((lower.includes('funny') || lower.includes('laugh') || lower.includes('humor')) && !genres.some(g => g.name === 'comedy')) {
            addGenre('comedy', 0.8);
        }
        if ((lower.includes('cowboy') || lower.includes('western')) && !genres.some(g => g.name === 'western')) {
            addGenre('western', 0.8);
        }
        if (lower.includes('anime')) {
            addGenre('animation', 0.9);
            if (!languages.includes('ja')) languages.push('ja');
        }
        if (lower.includes('happy ending') || lower.includes('feel good') || lower.includes('wholesome')) {
            addGenre('comedy', 0.6);
            addGenre('family', 0.6);
        }

        let mediaType: 'movie' | 'tv' | 'both' = 'movie';
        if (lower.includes('series') || lower.includes('tv') || lower.includes('show') || lower.includes('episode')) {
            mediaType = 'tv';
        }
        if (lower.includes('anime') || (/\b(movie|movies|film|films)\b/.test(lower) && /\b(series|shows|tv)\b/.test(lower))) {
            mediaType = 'both';
        }

        const exclusion = lower.match(/\b(?:no|exclude|excluding|without)\s+([a-z -]+)/)?.[1];
        const excludeGenres = knownGenres.filter(genre => exclusion?.startsWith(genre));
        const onlyTitle = quoted && !person && /\b(find|identify|called|titled)\b/.test(lower) ? quoted[1] : null;
        const keywords = extractPlotKeywords(text);
        const intent = inferLocalIntent(
            text,
            Boolean(person || onlyTitle),
            Boolean(genres.length || languages.length || excludeGenres.length || explicitYears.length),
        );

        return {
            input: text,
            intent,
            languages,
            genres: genres.filter(genre => !excludeGenres.includes(genre.name)),
            excludeGenres,
            people: person ? [{ name: person[2].trim(), role: person[1].toLowerCase() === 'starring' ? 'actor' : 'director' }] : [],
            yearRange: { from, to },
            moods: [],
            keywords,
            confidence: intent === 'plot_identification' ? 0.3 : 0.5,
            explain: intent === 'plot_identification'
                ? 'AI plot identification was unavailable; showing genre-matched alternatives.'
                : 'Using keyword and genre matching to find these titles.',
            suggestedTitles: [],
            exactMatchTitle: onlyTitle ? { title: onlyTitle, type: mediaType === 'tv' ? 'tv' : 'movie', basis: 'title' } : null,
            fallback: true,
            mediaType,
            diagnostics: {
                provider: 'local-fallback',
                model,
                durationMs,
                failureCategory,
                fallbackUsed: true,
                strongCandidateFound: Boolean(onlyTitle),
            },
        };
    }
}
