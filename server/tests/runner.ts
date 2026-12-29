import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { checkModeration } from '../src/services/moderationService';
import { generateRecommendations, verifiedTitleMatches } from '../src/services/recommendations';
import { isAccountWideRateLimit, OpenRouterAdapter, resolveFreeModelChain, sanitizeCandidatePayload } from '../src/services/taste/openRouterAdapter';
import { ParsedConstraints, tasteSchema } from '../src/services/taste/types';
import { MetadataError, tmdbService } from '../src/services/tmdbService';

const manual: ParsedConstraints = { input: 'manual', languages: [], confidence: 1, explain: '' };
const candidate = { id: 7, title: 'The Signal', release_date: '2014-01-01', original_language: 'en' };

const cases: [string, () => void | Promise<void>][] = [
    ['serves movie and TV proxy responses and keeps missing titles distinct from upstream errors', async () => {
        const { app } = await import('../src/index');
        const original = tmdbService.appMetadata;
        tmdbService.appMetadata = route => {
            if (route === 'movie/7') return Promise.resolve({ id: 7, title: 'Film' });
            if (route === 'tv/7') return Promise.resolve({ id: 7, name: 'Series' });
            if (route === 'tv/8') return Promise.reject(new MetadataError(404, 'TITLE_NOT_FOUND'));
            if (route === 'movie/8') return Promise.resolve('<html>Unexpected</html>');
            if (route === 'movie/9') return Promise.reject(new MetadataError(429, 'METADATA_RATE_LIMIT', 10));
            return undefined;
        };
        const server = app.listen(0, '127.0.0.1');
        try {
            await new Promise<void>(resolve => server.once('listening', resolve));
            const address = server.address();
            assert(address && typeof address !== 'string');
            const get = (route: string) => fetch(`http://127.0.0.1:${address.port}/api/v1/metadata/${route}`);
            assert.equal((await (await get('movie/7')).json() as { title: string }).title, 'Film');
            assert.equal((await (await get('tv/7')).json() as { name: string }).name, 'Series');
            const missing = await get('tv/8');
            assert.equal(missing.status, 404);
            assert.deepEqual(await missing.json(), { code: 'TITLE_NOT_FOUND' });
            assert.equal((await get('movie/8')).status, 502);
            assert.equal((await get('tv/0')).status, 400);
            const limited = await get('movie/9');
            assert.equal(limited.status, 429);
            assert.equal(limited.headers.get('retry-after'), '10');
        } finally {
            tmdbService.appMetadata = original;
            await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        }
    }],
    ['validates structured outputs and rejects bad years and language codes', () => {
        assert(tasteSchema.safeParse(manual).success);
        assert(!tasteSchema.safeParse({ ...manual, languages: ['Malayalam'] }).success);
        assert(!tasteSchema.safeParse({ ...manual, yearRange: { from: 2027, to: 2020 } }).success);
        assert(!tasteSchema.safeParse({ needsConfirmation: true }).success);
        assert(!tasteSchema.safeParse({ ...manual, exactMatchTitle: { title: 'Title', type: 'person' } }).success);
    }],
    ['verifies original title, year and language without accepting the first result', () => {
        const items = [
            { ...candidate, title: 'The Signs' },
            { ...candidate, title: 'Signal', original_title: 'The Signal', release_date: '2007-01-01' },
            candidate,
            { ...candidate, original_language: 'hi' },
            { ...candidate, adult: true },
        ];
        assert.equal(verifiedTitleMatches(items, { title: 'The Signal' }, { ...manual, languages: ['en'] }).length, 2);
        assert.deepEqual(verifiedTitleMatches(items, { title: 'THE SIGNAL', year: 2014 }, { ...manual, languages: ['en'] }), [candidate]);
    }],
    ['returns ambiguous exact titles with a notice', async () => {
        const original = tmdbService.search;
        tmdbService.search = async () => ({ results: [candidate, { ...candidate, id: 8, release_date: '2007-01-01' }] });
        try {
            const result = await generateRecommendations({ ...manual, exactMatchTitle: { title: 'The Signal', type: 'movie' } }, true);
            assert.equal(result.items.length, 2);
            assert.match(result.notice ?? '', /several/i);
        } finally { tmdbService.search = original; }
    }],
    ['discovers both media types, preserves languages and never requests an invalid page', async () => {
        const original = tmdbService.discover;
        const queries: Record<string, unknown>[] = [];
        tmdbService.discover = async (type, params) => {
            const filters = params as Record<string, unknown>;
            queries.push(filters);
            return { total_pages: 1, results: [{
                ...candidate, original_language: filters.with_original_language as string,
                ...(type === 'tv' ? { name: 'The Signal TV', title: undefined, first_air_date: '2014-01-01' } : {}),
            }] };
        };
        try {
            const result = await generateRecommendations({
                ...manual, mediaType: 'both', languages: ['ml', 'ta'],
                genres: [{ id: 28, name: '', confidence: 1 }], yearRange: { from: 2010, to: 2029 },
            }, true);
            assert.deepEqual(result.items.map(item => item.media_type).sort(), ['movie', 'tv']);
            assert.equal(queries.length, 4);
            assert.deepEqual(new Set(queries.map(query => query.with_original_language)), new Set(['ml', 'ta']));
            assert(queries.every(query => query.page === undefined));
            assert(queries.some(query => query.with_genres === '10759' && query['first_air_date.gte']));
            assert(queries.some(query => query.with_genres === '28' && query['primary_release_date.gte']));
        } finally { tmdbService.discover = original; }
    }],
    ['verifies director credits and refuses actor-only results', async () => {
        const { searchPeople, credits } = tmdbService;
        tmdbService.searchPeople = async () => ({ results: [{ id: 1, name: 'Director Name' }] });
        tmdbService.credits = async () => ({
            cast: [{ ...candidate, media_type: 'movie' }],
            crew: [{ ...candidate, id: 9, media_type: 'movie', job: 'Director' }],
        });
        try {
            const result = await generateRecommendations({ ...manual, people: [{ name: 'Director Name', role: 'director' }] }, false);
            assert.deepEqual(result.items.map(item => item.id), [9]);
        } finally { Object.assign(tmdbService, { searchPeople, credits }); }
    }],
    ['distinguishes a provider outage from a legitimate empty result', async () => {
        const original = tmdbService.discover;
        try {
            tmdbService.discover = async () => { throw new Error('Unavailable'); };
            await assert.rejects(generateRecommendations(manual, false), /unavailable/i);
            tmdbService.discover = async () => ({ results: [], total_pages: 0 });
            assert.deepEqual((await generateRecommendations(manual, false)).items, []);
        } finally { tmdbService.discover = original; }
    }],
    ['deterministic provider fallback handles Malayalam, Tamil, series and relative dates', async () => {
        const original = process.env.OPENROUTER_API_KEY;
        delete process.env.OPENROUTER_API_KEY;
        try {
            const request = new OpenRouterAdapter();
            const result = await request.parseTaste('Malayalam and Tamil crime TV series from this year');
            assert.deepEqual(result.languages, ['ml', 'ta']);
            assert.equal(result.mediaType, 'tv');
            assert(result.fallback);
            assert.equal(result.yearRange?.to, new Date().getUTCFullYear());
        } finally {
            if (original !== undefined) process.env.OPENROUTER_API_KEY = original;
        }
    }],
    ['moderation flags a matching word and preserves words containing that substring', async () => {
        assert((await checkModeration('hate propaganda')).flagged);
        assert.equal((await checkModeration('a thriller about a killer')).flagged, false);
    }],
    ['recommendation pagination supports page cursors and exposes hasMore/nextCursor', async () => {
        const originalDiscover = tmdbService.discover;
        tmdbService.discover = (async (_type, options) => {
            const pageNum = (options as { page?: number }).page ?? 1;
            return {
                page: pageNum,
                total_pages: 5,
                results: Array.from({ length: 20 }, (_, i) => ({
                    id: (pageNum - 1) * 100 + i + 1,
                    title: `Title ${pageNum}-${i + 1}`,
                    poster_path: '/p.jpg',
                    backdrop_path: '/b.jpg',
                    original_language: 'en',
                    vote_average: 7.5,
                    vote_count: 100,
                    genre_ids: [18],
                })),
            };
        }) as typeof tmdbService.discover;
        try {
            const p1 = await generateRecommendations({
                input: 'manual',
                languages: [],
                genres: [{ id: 18, name: 'Drama', confidence: 1 }],
                mediaType: 'movie',
                moods: [],
                confidence: 1,
                explain: '',
            }, false, undefined, 1);
            assert.equal(p1.items.length, 20);
            assert.equal(p1.hasMore, true);
            assert.equal(p1.nextCursor, 2);
            assert.equal(p1.items[0].backdrop_path, '/b.jpg');
            assert.equal(p1.items[0].matchKind, 'discovery');
            const p2 = await generateRecommendations({
                input: 'manual',
                languages: [],
                genres: [{ id: 18, name: 'Drama', confidence: 1 }],
                mediaType: 'movie',
                moods: [],
                confidence: 1,
                explain: '',
            }, false, undefined, 2);
            assert.equal(p2.items.length, 20);
            assert.equal(p2.nextCursor, 3);
            assert.notEqual(p1.items[0].id, p2.items[0].id);
        } finally {
            tmdbService.discover = originalDiscover;
        }
    }],
    ['fallback recognizes sci fi, extracts plot keywords, and classifies plot_identification intent', async () => {
        const original = process.env.OPENROUTER_API_KEY;
        delete process.env.OPENROUTER_API_KEY;
        try {
            const request = new OpenRouterAdapter();
            const result = await request.parseTaste(
                'Sci fi movie in which the father goes to space with team and he daughter saves the universe with gravity formula that father gave her earlier by time',
            );
            assert.equal(result.intent, 'plot_identification');
            assert(result.genres?.some(g => g.name === 'Science Fiction'));
            assert((result.keywords ?? []).length >= 3);
            assert(result.fallback);
            assert.equal(result.diagnostics?.fallbackUsed, true);
        } finally {
            if (original !== undefined) process.env.OPENROUTER_API_KEY = original;
        }
    }],
    ['prioritizes strongest_plot_match at #1 with matchKind and backdrop_path despite popularity', async () => {
        const originalSearch = tmdbService.search;
        const originalSimilar = tmdbService.similar;
        tmdbService.search = (async (_type, query) => {
            if (normalizeForTest(query) === 'interstellar') {
                return {
                    results: [{
                        id: 157336,
                        title: 'Interstellar',
                        release_date: '2014-11-05',
                        original_language: 'en',
                        poster_path: '/interstellar.jpg',
                        backdrop_path: '/interstellar-bg.jpg',
                        overview: 'A father travels through a wormhole in space while his daughter solves the gravity equation.',
                        vote_average: 8.4,
                        vote_count: 34000,
                    }],
                };
            }
            return { results: [] };
        }) as typeof tmdbService.search;
        tmdbService.similar = (async () => ({
            results: [{
                id: 999999,
                title: 'Higher Popularity Space Film',
                release_date: '2020-01-01',
                original_language: 'en',
                poster_path: '/other.jpg',
                backdrop_path: '/other-bg.jpg',
                overview: 'Generic space adventure.',
                vote_average: 9.5,
                vote_count: 50000,
            }],
        })) as typeof tmdbService.similar;
        try {
            const result = await generateRecommendations({
                input: 'Sci fi movie in which the father goes to space with team and he daughter saves the universe with gravity formula that father gave her earlier by time',
                intent: 'plot_identification',
                languages: [],
                genres: [{ name: 'Science Fiction', confidence: 0.95 }],
                keywords: ['father', 'space', 'daughter', 'gravity', 'time'],
                confidence: 0.92,
                explain: 'Plot match',
                exactMatchTitle: { title: 'Interstellar', type: 'movie', year: 2014, basis: 'plot' },
                mediaType: 'movie',
            }, true);
            assert.equal(result.items[0].id, 157336);
            assert.equal(result.items[0].matchKind, 'strongest_plot_match');
            assert.equal(result.items[0].backdrop_path, '/interstellar-bg.jpg');
            assert.equal(result.items[1].matchKind, 'related');
        } finally {
            tmdbService.search = originalSearch;
            tmdbService.similar = originalSimilar;
        }
    }],
    ['evaluates 30-query deterministic intent and constraint pipeline', async () => {
        const original = process.env.OPENROUTER_API_KEY;
        delete process.env.OPENROUTER_API_KEY;
        const evalQueries: { input: string; expectIntent?: string[]; expectLang?: string; expectMedia?: string; expectGenre?: string }[] = [
            { input: 'Sci fi movie in which the father goes to space with team and he daughter saves the universe with gravity formula that father gave her earlier by time', expectIntent: ['plot_identification'], expectGenre: 'Science Fiction', expectMedia: 'movie' },
            { input: 'movie where a man relives the same day in a small town with a groundhog', expectIntent: ['plot_identification'] },
            { input: 'film about dreams inside dreams to plant an idea in a CEO mind', expectIntent: ['plot_identification'] },
            { input: 'korean movie where a poor family infiltrates a rich household', expectIntent: ['plot_identification', 'filtered_discovery'], expectLang: 'ko', expectMedia: 'movie' },
            { input: 'series about a chemistry teacher who starts cooking meth after cancer', expectIntent: ['plot_identification'], expectMedia: 'tv' },
            { input: 'anime film where a girl enters a spirit world and parents turn into pigs', expectIntent: ['plot_identification'], expectGenre: 'Animation' },
            { input: 'movie where a linguist communicates with alien heptapods using circular symbols', expectIntent: ['plot_identification'] },
            { input: 'german series about time travel and missing children in a cave', expectIntent: ['plot_identification'], expectLang: 'de', expectMedia: 'tv' },
            { input: 'sci fi film where humanity lives in a simulated reality and chooses red pill', expectIntent: ['plot_identification'], expectGenre: 'Science Fiction' },
            { input: 'movie about a pianist and actress chasing dreams in Los Angeles', expectIntent: ['plot_identification'] },
            { input: 'similar to Interstellar and Arrival', expectIntent: ['similar'] },
            { input: 'movies like Inception', expectIntent: ['similar'] },
            { input: 'shows like Breaking Bad', expectIntent: ['similar'], expectMedia: 'tv' },
            { input: 'films directed by Christopher Nolan', expectIntent: ['person_or_title', 'discovery'] },
            { input: 'thrillers starring Leonardo DiCaprio', expectIntent: ['person_or_title', 'filtered_discovery', 'discovery'], expectGenre: 'Thriller' },
            { input: 'Malayalam and Tamil crime TV series from this year', expectIntent: ['filtered_discovery', 'discovery'], expectLang: 'ml', expectMedia: 'tv' },
            { input: '90s Hindi action movies', expectIntent: ['filtered_discovery', 'discovery'], expectLang: 'hi', expectGenre: 'Action' },
            { input: 'Japanese horror films from 2000 to 2015', expectIntent: ['filtered_discovery', 'discovery'], expectLang: 'ja', expectGenre: 'Horror' },
            { input: 'uplifting family comedy movies', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'Comedy' },
            { input: 'dark mystery thriller excluding horror', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'Thriller' },
            { input: 'french romantic drama', expectIntent: ['filtered_discovery', 'discovery'], expectLang: 'fr', expectGenre: 'Drama' },
            { input: 'spanish crime series', expectIntent: ['filtered_discovery', 'discovery'], expectLang: 'es', expectMedia: 'tv' },
            { input: 'old western cowboy movies', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'Western' },
            { input: 'documentary about nature', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'Documentary' },
            { input: 'scifi space thriller', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'Science Fiction' },
            { input: 'animated fantasy adventure', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'Animation' },
            { input: 'war drama from 2010s', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'War' },
            { input: 'feel good musical comedy', expectIntent: ['filtered_discovery', 'discovery'], expectGenre: 'Music' },
            { input: 'telugu action thriller', expectIntent: ['filtered_discovery', 'discovery'], expectLang: 'te', expectGenre: 'Action' },
            { input: 'kannada mystery drama', expectIntent: ['filtered_discovery', 'discovery'], expectLang: 'kn', expectGenre: 'Mystery' },
        ];
        try {
            const adapter = new OpenRouterAdapter();
            const failures: string[] = [];
            for (const q of evalQueries) {
                const res = await adapter.parseTaste(q.input);
                if (q.expectIntent && !q.expectIntent.includes(res.intent ?? '')) failures.push(`${q.input}: intent=${res.intent}`);
                else if (q.expectLang && !res.languages.includes(q.expectLang)) failures.push(`${q.input}: langs=${res.languages.join(',')}`);
                else if (q.expectMedia && res.mediaType !== q.expectMedia) failures.push(`${q.input}: media=${res.mediaType}`);
                else if (q.expectGenre && !res.genres?.some(g => g.name.toLowerCase() === q.expectGenre!.toLowerCase())) failures.push(`${q.input}: genres=${res.genres?.map(g => g.name).join(',')}`);
            }
            assert.equal(failures.length, 0, `Deterministic eval failures (${failures.length}/30):\n${failures.join('\n')}`);
        } finally {
            if (original !== undefined) process.env.OPENROUTER_API_KEY = original;
        }
    }],
    ['enforces free-only configurable OpenRouter model chain and sanitizes invalid character roles', () => {
        const prevModel = process.env.OPENROUTER_MODEL;
        const prevFallbacks = process.env.OPENROUTER_FALLBACK_MODELS;
        try {
            delete process.env.OPENROUTER_MODEL;
            delete process.env.OPENROUTER_FALLBACK_MODELS;
            assert.deepEqual(resolveFreeModelChain(), [
                'particle-ai/particle-1:free',
                'nvidia/nemotron-3.5-lightning:free',
                'google/gemma-4-26b-a4b-it:free',
                'openrouter/free',
            ]);
            process.env.OPENROUTER_MODEL = 'openai/gpt-4o';
            process.env.OPENROUTER_FALLBACK_MODELS = 'nvidia/nemotron-3.5-lightning:free,anthropic/claude-3.5-sonnet';
            assert.deepEqual(resolveFreeModelChain(), ['nvidia/nemotron-3.5-lightning:free']);
            const cleaned = sanitizeCandidatePayload({
                people: [
                    { name: 'Walter White', role: 'chemistry teacher' },
                    { name: 'Christopher Nolan', role: 'director' },
                ],
            });
            assert.deepEqual(cleaned.people, [{ name: 'Christopher Nolan', role: 'director' }]);
        } finally {
            if (prevModel === undefined) delete process.env.OPENROUTER_MODEL;
            else process.env.OPENROUTER_MODEL = prevModel;
            if (prevFallbacks === undefined) delete process.env.OPENROUTER_FALLBACK_MODELS;
            else process.env.OPENROUTER_FALLBACK_MODELS = prevFallbacks;
        }
    }],
    ['distinguishes account-wide quota exhaustion from provider-specific 429 rate limits', async () => {
        assert.equal(isAccountWideRateLimit(429, {}, '{"error":{"message":"Provider returned error","metadata":{"raw":"model is temporarily rate-limited upstream"}}}'), false);
        assert.equal(isAccountWideRateLimit(429, {}, '{"error":{"message":"Rate limit exceeded: free-models-per-day"}}'), true);
        assert.equal(isAccountWideRateLimit(402, {}, '{}'), true);

        const axios = require('axios');
        const origPost = axios.post;
        const prevKey = process.env.OPENROUTER_API_KEY;
        process.env.OPENROUTER_API_KEY = 'test-key';
        let calls = 0;
        axios.post = async () => {
            calls += 1;
            const err = new Error('Rate limit');
            (err as { isAxiosError?: boolean; response?: unknown }).isAxiosError = true;
            (err as { response?: unknown }).response = {
                status: 429,
                headers: { 'retry-after': '120' },
                data: { error: { message: 'Rate limit exceeded: free-models-per-day' } },
            };
            throw err;
        };
        try {
            const adapter = new OpenRouterAdapter();
            const res = await adapter.parseTaste('Sci fi movie in which the father goes to space');
            assert.equal(calls, 1, 'Account-wide quota exhaustion must stop after 1 request without calling fallback models');
            assert.equal(res.fallback, true);
            assert.equal(res.diagnostics?.failureCategory, 'rate_limit');
        } finally {
            axios.post = origPost;
            if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
            else process.env.OPENROUTER_API_KEY = prevKey;
        }
    }],
];

function normalizeForTest(value: string) {
    return value.toLowerCase().trim();
}

async function run() {
    if (process.argv.includes('--live')) {
        dotenv.config();
        if (!process.env.OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY is required for the live suite');
        cases.length = 0;
        const provider = new OpenRouterAdapter();
        const fixtures = JSON.parse(readFileSync(path.join(__dirname, 'testCases.json'), 'utf8'));
        for (const fixture of fixtures) {
            const { input, expected } = fixture;
            cases.push([`live ${cases.length + 1}`, async () => {
                if (expected.needsConfirmation) {
                    assert((await checkModeration(input)).flagged);
                    return;
                }
                const result = await provider.parseTaste(input);
                assert(!result.fallback, 'Provider returned a fallback');
                for (const language of expected.languages ?? []) assert(result.languages.includes(language));
                for (const genre of expected.genres ?? []) {
                    assert(result.genres?.some(entry => entry.name.toLowerCase().includes(genre.toLowerCase())));
                }
                for (const mood of expected.moods ?? []) {
                    assert(result.moods?.some(value => value.toLowerCase().includes(mood.toLowerCase())));
                }
                if (expected.mediaType) assert.equal(result.mediaType, expected.mediaType);
                if (expected.yearRange) assert.deepEqual(result.yearRange, expected.yearRange);
                if (expected.exactMatchTitle) assert.deepEqual(result.exactMatchTitle, expected.exactMatchTitle);
            }]);
        }
    }

    let failed = 0;
    for (const [name, test] of cases) {
        try {
            await test();
            console.log('PASS', name);
        } catch (error) {
            console.error('FAIL', name, error instanceof Error ? error.message : 'Unknown error');
            failed += 1;
        }
    }
    console.log(`${cases.length - failed} passed, ${failed} failed`);
    if (failed) process.exitCode = 1;
}

void run().catch(error => {
    console.error(error instanceof Error ? error.message : 'Test run failed');
    process.exitCode = 1;
});
