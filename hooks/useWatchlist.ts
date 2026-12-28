import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, onSnapshot, runTransaction, Timestamp } from 'firebase/firestore';
import { useCallback } from 'react';
import { db } from '../services/firebase';
import { localStorage } from '../services/localStorage';
import { isMediaType, mediaKey } from '../services/mediaIdentity';
import { applyWatchlistPatch, compactWatchlistPatch, importWatchlistPatch, parseWatchlistItem, reorderPatch, WatchlistItem, WatchlistPatch } from '../services/watchlistModel';
import { useLocalSync } from './useLocalSync';

export type { WatchlistItem } from '../services/watchlistModel';

export const watchlistResource = {
    name: 'watchlist',
    empty: [] as WatchlistItem[],
    migrate: async (uid: string) => {
        if (!uid.startsWith('guest_')) return [];
        const raw = await AsyncStorage.getItem(`guest_watchlist_${uid}`);
        if (raw === null) return [];
        const stored: unknown = JSON.parse(raw);
        if (!Array.isArray(stored)) throw new Error('Invalid legacy watchlist');
        return stored.map((item, index) => parseWatchlistItem(item, String(index)))
            .sort((a, b) => a.position - b.position);
    },
    apply: applyWatchlistPatch,
    compact: compactWatchlistPatch,
    hasData: (items: WatchlistItem[]) => items.length > 0,
    subscribe: (uid: string, accept: (items: WatchlistItem[]) => void, onError: () => void) =>
        onSnapshot(collection(db, 'users', uid, 'watchlist'), { includeMetadataChanges: true }, snapshot => {
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
            const items = new Map<string, WatchlistItem>();
            const overrides = new Map<string, WatchlistItem | null>();
            try {
                for (const row of snapshot.docs) {
                    const data = row.data();
                    if (/^(movie|tv|legacy):/.test(row.id)) {
                        overrides.set(row.id, data.deleted === true ? null : parseWatchlistItem(data, row.id));
                    } else {
                        const item = parseWatchlistItem(data, row.id);
                        items.set(item.key, item);
                    }
                }
            } catch {
                onError();
                return;
            }
            for (const [key, item] of overrides) {
                if (item) items.set(key, { ...item, key });
                else items.delete(key);
            }
            accept([...items.values()].sort((a, b) => a.position - b.position || a.key.localeCompare(b.key)));
        }, onError),
    send: async (uid: string, patch: WatchlistPatch, operationId: string) => {
        const confirmed: WatchlistPatch = {};
        const entries = Object.entries(patch);
        for (let start = 0; start < entries.length; start += 150) {
            const chunk = entries.slice(start, start + 150);
            const acknowledged = await runTransaction(db, async transaction => {
                const rows = await Promise.all(chunk.map(async ([key, change]) => {
                    const ref = doc(db, 'users', uid, 'watchlist', key);
                    const canonical = await transaction.get(ref);
                    const previous: unknown = canonical.data()?._recentOperations;
                    const recent = Array.isArray(previous) ? previous.filter(id => typeof id === 'string').slice(-11) : [];
                    if (recent.includes(operationId)) {
                        const data = canonical.data();
                        return {
                            ref, change: undefined, recent,
                            current: !data || data.deleted === true ? null : { ...parseWatchlistItem(data, key), key },
                        };
                    }
                    if (!change || 'movieId' in change) return { ref, change, recent };
                    if (canonical.exists()) {
                        return canonical.data().deleted === true ? { ref, change: undefined, recent, current: null } : { ref, change, recent };
                    }
                    const [type, id] = key.split(':');
                    const legacy = await transaction.get(doc(db, 'users', uid, 'watchlist', id));
                    if (!legacy.exists()) return { ref, change: undefined, recent, current: null };
                    const item = parseWatchlistItem(legacy.data(), id);
                    if ((isMediaType(type) && item.key === key) || (type === 'legacy' && item.key === key)) {
                        return { ref, change: { ...item, ...change }, recent };
                    }
                    return { ref, change: undefined };
                }));
                const result: WatchlistPatch = {};
                for (const { ref, change, recent, current } of rows) {
                    if (change === undefined) {
                        result[ref.id] = current ?? null;
                        continue;
                    }
                    result[ref.id] = change;
                    const _recentOperations = [...recent, operationId];
                    if (change === null) transaction.set(ref, { deleted: true, _recentOperations });
                    else if ('movieId' in change) {
                        const data = JSON.parse(JSON.stringify(change));
                        if (change.addedAt) data.addedAt = new Timestamp(change.addedAt.seconds, change.addedAt.nanoseconds);
                        transaction.set(ref, { ...data, _recentOperations });
                    } else transaction.update(ref, { ...change, _recentOperations });
                }
                return result;
            }, { maxAttempts: 2 });
            Object.assign(confirmed, acknowledged);
        }
        return confirmed;
    },
};

export async function readGuestWatchlist(uid: string): Promise<WatchlistItem[]> {
    if (!uid.startsWith('guest_')) throw new Error('Invalid guest account');
    const saved = await localStorage.getItem(`@cineshelf/v1/watchlist/${uid}`);
    return saved === null ? watchlistResource.migrate(uid) : JSON.parse(saved).base;
}

export function useWatchlist(uid: string | undefined) {
    const { data: watchlist, status, mutate } = useLocalSync(uid, watchlistResource);

    const addMovieToWatchlist = useCallback((movie: {
        id: number; title: string; poster_path: string; media_type?: string;
        release_date?: string; first_air_date?: string; vote_average?: number;
    }) => mutate(items => {
        const type = movie.media_type ?? 'movie';
        if (!isMediaType(type) || !Number.isSafeInteger(movie.id) || movie.id <= 0) throw new Error('Invalid media');
        const key = mediaKey(type, movie.id);
        if (items.some(item => item.key === key)) return;
        const addedAt = Timestamp.now();
        return { [key]: {
            key, movieId: String(movie.id), media_type: type,
            title: movie.title, posterPath: movie.poster_path,
            addedAt: { seconds: addedAt.seconds, nanoseconds: addedAt.nanoseconds },
            position: (items.at(-1)?.position ?? -1) + 1, source: 'tmdb',
            release_date: movie.release_date, first_air_date: movie.first_air_date,
            vote_average: movie.vote_average,
        } };
    }), [mutate]);

    const removeEntry = useCallback((key: string) => mutate(items =>
        items.some(item => item.key === key) ? { [key]: null } : undefined
    ), [mutate]);

    const removeMovieFromWatchlist = useCallback((id: number, type: string) => {
        if (!isMediaType(type)) return Promise.reject(new Error('Invalid media type'));
        return removeEntry(mediaKey(type, id));
    }, [removeEntry]);

    const updateWatchlistOrder = useCallback((ordered: WatchlistItem[]) => mutate(items =>
        reorderPatch(items, ordered)
    ), [mutate]);

    const importWatchlist = useCallback((incoming: WatchlistItem[]) => mutate(items =>
        importWatchlistPatch(items, incoming)
    ), [mutate]);

    return { watchlist, importWatchlist, loading: status === 'loading', status, addMovieToWatchlist, removeMovieFromWatchlist, removeEntry, updateWatchlistOrder };
}
