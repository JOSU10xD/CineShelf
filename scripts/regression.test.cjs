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
const { loadRecommendations, readRecommendations } = require('../services/recommendations');
const tick = () => new Promise(resolve => setImmediate(resolve));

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
    assert(JSON.parse(storage.get('@cineshelf/v1/recommendations/user-c')).pending.retryAt > Date.now());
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
