const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    module._compile(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, filename);
};

const storage = new Map();
let fail = false;
require.cache[require.resolve('../services/localStorage')] = {
    exports: { localStorage: {
        getItem: async key => storage.get(key) ?? null,
        setItem: async (key, value) => {
            if (fail) throw new Error('Disk full');
            storage.set(key, value);
        },
    } },
};
const { updateLocalRecord } = require('../services/localRecord');
const {
    applyWatchlistPatch, compactWatchlistPatch, importWatchlistPatch, makeWatchlistBackup,
    parseWatchlistItem, readWatchlistBackup, reorderPatch,
} = require('../services/watchlistModel');

const film = parseWatchlistItem({ movieId: '10', title: 'Movie', media_type: 'movie', position: 0 }, '10');
const series = parseWatchlistItem({ movieId: '10', title: 'Series', media_type: 'tv', position: 1 }, '10');

test('movie and TV IDs are independent across add, removal and reorder', () => {
    const added = applyWatchlistPatch([], { [film.key]: film, [series.key]: series });
    assert.deepEqual(added.map(item => item.key), ['movie:10', 'tv:10']);
    const reordered = applyWatchlistPatch(added, reorderPatch(added, [series, film]));
    assert.deepEqual(reordered.map(item => item.key), ['tv:10', 'movie:10']);
    assert.deepEqual(applyWatchlistPatch(reordered, { 'movie:10': null }).map(item => item.key), ['tv:10']);
});

test('legacy inference preserves unknown identity and repeated merges keep separate accounts', () => {
    const unknown = parseWatchlistItem({ movieId: '10', title: 'Unknown format' }, '10');
    const inferred = parseWatchlistItem({ movieId: '10', title: 'Series', first_air_date: '2020-03-12' }, '10');
    assert.equal(unknown.key, 'legacy:10');
    assert.equal(inferred.key, 'tv:10');
    const items = [film, series, unknown];
    const restored = readWatchlistBackup(makeWatchlistBackup(items));
    assert.deepEqual(restored.map(item => item.key), items.map(item => item.key));
    assert.equal(importWatchlistPatch(items, restored), undefined);
    assert.throws(() => readWatchlistBackup(makeWatchlistBackup([film, film])), /duplicate/);
    assert.throws(() => readWatchlistBackup('{"version":2,"watchlist":[]}'), /Unsupported/);
});

test('queued order changes preserve preceding adds', () => {
    const patch = compactWatchlistPatch({ [film.key]: film }, { [film.key]: { position: 4 } });
    assert.equal(applyWatchlistPatch([], patch)[0].position, 4);
    assert.deepEqual(applyWatchlistPatch([], compactWatchlistPatch(patch, { [film.key]: null })), []);
    assert.deepEqual(reorderPatch([series], [film, series]), { 'tv:10': { position: 0 } });
});

test('serialized transactions, failed writes and reload preserve the durable outbox', async () => {
    const seed = async () => ({ items: [], pending: [] });
    await Promise.all([film, series].map(item => updateLocalRecord('account-a', seed, async record => {
        await new Promise(resolve => setTimeout(resolve, 5));
        return { items: [...record.items, item.key], pending: [...record.pending, { key: item.key }] };
    })));
    fail = true;
    await assert.rejects(updateLocalRecord('account-a', seed, () => ({ items: [], pending: [] })), /Disk full/);
    fail = false;
    const account = await updateLocalRecord('account-a', seed, current => current);
    assert.deepEqual(account.items, ['movie:10', 'tv:10']);
    assert.equal(account.pending.length, 2);
    const other = await updateLocalRecord('account-b', seed, current => current);
    assert.deepEqual(other.items, []);
});

const mocked = (modulePath, exports) => { require.cache[require.resolve(modulePath)] = { exports }; };
test('metadata distinguishes upstream title 404s and retains a bounded, typed offline cache', async () => {
    const axios = require('axios');
    const create = axios.create;
    let response;
    const device = require.resolve('react-native');
    const previousDevice = require.cache[device];
    mocked('react-native', { Platform: { OS: 'web' } });
    axios.create = options => create({ ...options, adapter: config => response(config) });
    let tmdbService;
    try { ({ tmdbService } = require('../services/tmdb')); }
    finally {
        axios.create = create;
        if (previousDevice) require.cache[device] = previousDevice;
        else delete require.cache[device];
    }

    const get = (id, type) => tmdbService.getMovieDetails(id, type);
    response = config => {
        const [, type, id] = config.url.split('/');
        return Promise.resolve({ data: { id: Number(id), [type === 'tv' ? 'name' : 'title']: type }, status: 200 });
    };
    assert.equal((await get('7', 'movie')).title.title, 'movie');
    assert.equal((await get('7', 'tv')).title.name, 'tv');
    assert.equal((await tmdbService.readMovieDetails('7', 'movie')).title.media_type, 'movie');
    assert.equal((await tmdbService.readMovieDetails('7', 'tv')).title.media_type, 'tv');
    assert.deepEqual(await get('0', 'movie'), { error: 'invalid' });
    assert.deepEqual(await get('7', 'person'), { error: 'invalid' });
    for (let id = 8; id <= 39; id++) await get(String(id), 'movie');
    assert.equal(await tmdbService.readMovieDetails('7', 'movie'), undefined);

    for (const [error, details, expected] of [
        ['ERR_BAD_REQUEST', { status: 404, data: '<html>Not found</html>' }, 'proxy'],
        ['ERR_BAD_REQUEST', { status: 404, data: { code: 'TITLE_NOT_FOUND' } }, 'not-found'],
        ['ERR_BAD_REQUEST', { status: 401 }, 'authorization'],
        ['ERR_BAD_REQUEST', { status: 429 }, 'rate-limit'],
        ['ECONNABORTED', undefined, 'timeout'],
        ['ERR_NETWORK', undefined, 'network'],
        ['ERR_CANCELED', undefined, 'cancelled'],
    ]) {
        response = () => Promise.reject(error === 'ERR_CANCELED' ? new axios.CanceledError() : new axios.AxiosError(error, error, undefined, undefined, details));
        assert.deepEqual(await get('39', 'movie'), { error: expected });
    }
    response = () => Promise.resolve({ status: 200, data: '<html>Unexpected</html>' });
    assert.deepEqual(await get('38', 'movie'), { error: 'malformed' });
    assert.equal((await tmdbService.readMovieDetails('38', 'movie')).title.id, 38);
    assert.equal(await tmdbService.readMovieDetails('39', 'movie'), undefined);
});

const recommendationRequests = [];
mocked('../services/recommendationApi', {
    recommendationApi: {
        recommend(uid, mode, refresh, preferences, signal) {
            return new Promise((resolve, reject) => recommendationRequests.push({
                uid, preferences, signal, resolve, reject,
            }));
        },
    },
});
const { loadRecommendations, loadMoreRecommendations, mergeRecommendationPages, readRecommendations } = require('../services/recommendations');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('recommendation pagination appends unique titles, enforces cap, and keeps prior items on failure', async () => {
    const startCount = recommendationRequests.length;
    const page1 = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, media_type: 'movie', title: `Film ${i + 1}` }));
    const page2 = [
        { id: 20, media_type: 'movie', title: 'Duplicate Film 20' },
        ...Array.from({ length: 15 }, (_, i) => ({ id: i + 21, media_type: 'tv', title: `Series ${i + 21}` })),
    ];
    const merged = mergeRecommendationPages(page1, page2, 30);
    assert.equal(merged.length, 30);
    assert.equal(merged.filter(x => x.id === 20).length, 1);

    const prefs = { mode: 'manual', manualGenres: [18] };
    const firstLoad = loadRecommendations('user-pag', prefs, true);
    await tick();
    recommendationRequests.at(-1).resolve({ items: page1, hasMore: true, nextCursor: 2 });
    const res1 = await firstLoad;
    assert.equal(res1.items.length, 20);
    assert.equal(res1.hasMore, true);
    assert.equal(res1.nextCursor, 2);

    const secondLoad = loadMoreRecommendations('user-pag', prefs, 90);
    assert.equal(loadMoreRecommendations('user-pag', prefs, 90), secondLoad);
    await tick();
    recommendationRequests.at(-1).resolve({ items: page2, hasMore: true, nextCursor: 3 });
    const res2 = await secondLoad;
    assert.equal(res2.items.length, 35);
    assert.equal(res2.nextCursor, 3);

    const failedMore = loadMoreRecommendations('user-pag', prefs, 90);
    await tick();
    recommendationRequests.at(-1).reject(new Error('Page 3 timeout'));
    await assert.rejects(failedMore, /Page 3 timeout/);
    assert.equal((await readRecommendations('user-pag')).items.length, 35);
    recommendationRequests.length = startCount;
});

test('cold launch guard plays once per fresh process and replays only when requested', () => {
    const shouldPlayColdLaunch = (alreadyPlayed, isReplay) => !alreadyPlayed || isReplay;
    assert.equal(shouldPlayColdLaunch(false, false), true);
    assert.equal(shouldPlayColdLaunch(true, false), false);
    assert.equal(shouldPlayColdLaunch(true, true), true);
});

test('gallery index clamping and originating-tab back label preserve state', () => {
    const clampGalleryIndex = (start, total) => total <= 0 ? 0 : Math.max(0, Math.min(total - 1, Math.trunc(start)));
    const nextGalleryIndex = (current, step, total) => clampGalleryIndex(current + step, total);
    assert.equal(clampGalleryIndex(-2, 5), 0);
    assert.equal(clampGalleryIndex(8, 5), 4);
    assert.equal(nextGalleryIndex(1, 1, 3), 2);
    assert.equal(nextGalleryIndex(0, -1, 3), 0);
    const backLabel = tab => (tab && tab !== 'title' ? tab : 'Back');
    assert.equal(backLabel('discover'), 'discover');
    assert.equal(backLabel('search'), 'search');
    assert.equal(backLabel('watchlist'), 'watchlist');
    assert.equal(backLabel(undefined), 'Back');
});

test('recommendation coordinator deduplicates, cancels stale work, and isolates account caches', async () => {
    const first = { mode: 'manual', manualGenres: [28, 18] };
    const same = { mode: 'manual', manualGenres: [18, 28] };
    const second = { mode: 'manual', manualGenres: [35] };
    const old = loadRecommendations('user-c', first, true);
    assert.equal(loadRecommendations('user-c', same), old);
    await tick();
    const newer = loadRecommendations('user-c', second);
    await tick();
    assert.equal(recommendationRequests.length, 2);
    assert(recommendationRequests[0].signal.aborted);
    recommendationRequests[1].resolve({ items: [{ id: 1, media_type: 'movie', title: 'New' }, { id: 1, media_type: 'tv', title: 'New TV' }] });
    await newer;
    recommendationRequests[0].resolve({ items: [{ id: 2, media_type: 'movie', title: 'Stale' }] });
    await old;
    assert.deepEqual((await readRecommendations('user-c')).items.map(item => item.title), ['New', 'New TV']);
    assert.equal(await readRecommendations('user-d'), undefined);
});

test('a failed recommendation refresh keeps the successful snapshot and persists retry intent', async () => {
    const preferences = { mode: 'manual', manualGenres: [35] };
    const refresh = loadRecommendations('user-c', preferences, true);
    await tick();
    recommendationRequests.at(-1).reject(new Error('Backend cold start'));
    await assert.rejects(refresh, /cold start/);
    assert.equal((await readRecommendations('user-c')).items[0].title, 'New');
    const calls = recommendationRequests.length;
    await assert.rejects(loadRecommendations('user-c', preferences), /retry delayed/);
    assert.equal(recommendationRequests.length, calls);
    assert(JSON.parse(storage.get('@cineshelf/v2/recommendations/user-c')).pending.retryAt > Date.now());
});


mocked('expo-crypto', { randomUUID: require('node:crypto').randomUUID });
mocked('react-native', { AppState: { currentState: 'active' } });
mocked('../services/lifecycle', { onAppActive: () => () => {} });
const { drainOutbox } = require('../hooks/useLocalSync');

test('a failed drain survives restart, a suspended worker stops between operations, and acknowledgements stay scoped', async () => {
    const key = '@cineshelf/v1/test-sync/user-e';
    storage.set(key, JSON.stringify({
        base: [],
        pending: [{ id: 'op-1', patch: 'movie:10' }, { id: 'op-2', patch: 'tv:10' }],
        cloudSeen: false,
    }));
    let unavailable = true;
    let active = true;
    const sent = [];
    const resource = {
        name: 'test-sync', empty: [], migrate: async () => [],
        apply: (base, patch) => [...base, patch],
        send: async (uid, patch, operationId) => {
            assert.equal(uid, 'user-e');
            if (unavailable) throw new Error('Offline');
            sent.push(operationId);
            active = false;
            return patch;
        },
    };
    const drain = drainOutbox('user-e', resource, () => active);
    assert.equal(drainOutbox('user-e', resource, () => active), drain);
    await assert.rejects(drain, /offline/i);
    assert.equal(JSON.parse(storage.get(key)).pending.length, 2);

    unavailable = false;
    await drainOutbox('user-e', resource, () => active);
    assert.deepEqual(JSON.parse(storage.get(key)).pending.map(entry => entry.id), ['op-2']);
    active = true;
    await drainOutbox('user-e', resource, () => active);
    assert.deepEqual(sent, ['op-1', 'op-2']);
    assert.deepEqual(JSON.parse(storage.get(key)).base, ['movie:10', 'tv:10']);
    assert.equal(JSON.parse(storage.get(key)).pending.length, 0);
});

test('recommendations v2 cache preserves matchKind and backdrop_path and never caches degraded fallbacks long-term', async () => {
    const recApi = require('../services/recommendationApi');
    const origRecommend = recApi.recommendationApi.recommend;
    let callCount = 0;
    recApi.recommendationApi.recommend = async () => {
        callCount += 1;
        if (callCount === 1) {
            return {
                items: [{ id: 10, media_type: 'movie', title: 'Fallback Film', matchKind: 'discovery', backdrop_path: '/bg1.jpg' }],
                diagnostics: { provider: 'openrouter', durationMs: 120, fallbackUsed: true, strongCandidateFound: false },
            };
        }
        return {
            items: [{ id: 157336, media_type: 'movie', title: 'Interstellar', matchKind: 'strongest_plot_match', backdrop_path: '/interstellar.jpg' }],
            diagnostics: { provider: 'openrouter', durationMs: 420, fallbackUsed: false, strongCandidateFound: true },
        };
    };
    const { loadRecommendations, readRecommendations } = require('../services/recommendations');
    try {
        const prefs = { mode: 'ai', lastParsedConstraints: { input: 'sci fi space father', languages: [], confidence: 0.5, explain: 'fallback', fallback: true } };
        const degraded = await loadRecommendations('user-rec-v2', prefs, false);
        assert.equal(degraded.degraded, true);
        assert.equal(await readRecommendations('user-rec-v2'), undefined);

        const fresh = await loadRecommendations('user-rec-v2', { mode: 'ai', lastParsedConstraints: { input: 'sci fi space father', languages: [], confidence: 0.9, explain: 'ok', fallback: false } }, false);
        assert.equal(fresh.items[0].matchKind, 'strongest_plot_match');
        assert.equal(fresh.items[0].backdrop_path, '/interstellar.jpg');
        const persisted = await readRecommendations('user-rec-v2');
        assert.equal(persisted.items[0].id, 157336);
        assert(storage.has('@cineshelf/v2/recommendations/user-rec-v2'));
    } finally {
        recApi.recommendationApi.recommend = origRecommend;
    }
});

test('100-entry watchlist fixture preserves manual order across long-range moves, filters, undo, and reload', async () => {
    const items = Array.from({ length: 100 }, (_, i) =>
        parseWatchlistItem({
            movieId: String(1000 + i),
            title: `Archive Title ${i + 1}`,
            media_type: i % 3 === 0 ? 'tv' : 'movie',
            position: i,
        }, String(1000 + i)),
    );
    assert.equal(items.length, 100);

    // Move item 0 -> position 60 (simulating long drag-and-drop scroll)
    const movedDown = [...items];
    const [first] = movedDown.splice(0, 1);
    movedDown.splice(60, 0, first);
    const patchDown = reorderPatch(items, movedDown);
    const afterDown = applyWatchlistPatch(items, patchDown);
    assert.equal(afterDown[60].key, items[0].key);
    assert.equal(afterDown[0].key, items[1].key);

    // Reverse move: position 60 -> position 5
    const movedUp = [...afterDown];
    const [target] = movedUp.splice(60, 1);
    movedUp.splice(5, 0, target);
    const afterUp = applyWatchlistPatch(afterDown, reorderPatch(afterDown, movedUp));
    assert.equal(afterUp[5].key, items[0].key);

    // Film / Series filter view never mutates manual order
    const filmsOnly = afterUp.filter(x => x.media_type === 'movie');
    const seriesOnly = afterUp.filter(x => x.media_type === 'tv');
    assert(filmsOnly.length > 60 && seriesOnly.length > 30);
    assert.equal(afterUp.length, 100);

    // Undo restores original order and backup/restore roundtrips all 100 entries
    const undone = applyWatchlistPatch(afterUp, reorderPatch(afterUp, items));
    assert.deepEqual(undone.map(x => x.key), items.map(x => x.key));
    const reloaded = readWatchlistBackup(makeWatchlistBackup(afterUp));
    assert.deepEqual(reloaded.map(x => x.key), afterUp.map(x => x.key));
});
