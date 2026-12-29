import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { checkModeration } from '../src/services/moderationService';
import { generateRecommendations, verifiedTitleMatches } from '../src/services/recommendations';
import { OpenRouterAdapter } from '../src/services/taste/openRouterAdapter';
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
];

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
