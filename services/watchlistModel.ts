import { isMediaType, mediaKey, MediaType } from './mediaIdentity';

export interface WatchlistItem {
    key: string;
    movieId: string;
    title: string;
    posterPath: string;
    addedAt: { seconds: number; nanoseconds: number } | null;
    position: number;
    source: string;
    notes?: string;
    media_type?: MediaType;
    release_date?: string;
    first_air_date?: string;
    vote_average?: number;
}

type Change = WatchlistItem | { position: number } | null;
export type WatchlistPatch = Record<string, Change>;

export function parseWatchlistItem(value: unknown, legacyKey: string): WatchlistItem {
    if (!value || typeof value !== 'object') throw new Error('Invalid saved watchlist item');
    const data = value as Partial<WatchlistItem>;
    const id = String(data.movieId ?? legacyKey);
    if (!/^\d+$/.test(id) || typeof data.title !== 'string') throw new Error('Invalid saved watchlist item');
    const type = isMediaType(data.media_type) ? data.media_type
        : data.first_air_date && !data.release_date ? 'tv'
        : data.release_date && !data.first_air_date ? 'movie'
        : undefined;

    return {
        key: type ? mediaKey(type, id) : `legacy:${legacyKey}`,
        movieId: id,
        media_type: type,
        title: data.title,
        posterPath: typeof data.posterPath === 'string' ? data.posterPath : '',
        addedAt: data.addedAt && Number.isInteger(data.addedAt.seconds) &&
            data.addedAt.seconds >= -62135596800 && data.addedAt.seconds <= 253402300799 &&
            Number.isInteger(data.addedAt.nanoseconds) && data.addedAt.nanoseconds >= 0 && data.addedAt.nanoseconds < 1e9
            ? { seconds: data.addedAt.seconds, nanoseconds: data.addedAt.nanoseconds } : null,
        position: Number.isFinite(data.position) ? data.position! : 0,
        source: typeof data.source === 'string' ? data.source : 'tmdb',
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        release_date: typeof data.release_date === 'string' ? data.release_date : undefined,
        first_air_date: typeof data.first_air_date === 'string' ? data.first_air_date : undefined,
        vote_average: typeof data.vote_average === 'number' && Number.isFinite(data.vote_average) ? data.vote_average : undefined,
    };
}

export function makeWatchlistBackup(items: WatchlistItem[]) {
    return JSON.stringify({ version: 1, watchlist: items });
}

export function readWatchlistBackup(raw: string) {
    if (raw.length > 1_500_000) throw new Error('Backup is too large');
    const saved = JSON.parse(raw);
    if (saved?.version !== 1 || !Array.isArray(saved.watchlist) || saved.watchlist.length > 3000) {
        throw new Error('Unsupported watchlist backup');
    }
    const keys = new Set<string>();
    return saved.watchlist.map((item: WatchlistItem, index: number) => {
        const oldKey = /^legacy:[\w.-]{1,100}$/.test(item?.key) ? item.key.slice(7) : `backup-${index}`;
        const row = parseWatchlistItem(item, oldKey);
        if (!row.title.trim() || row.title.length > 500 || row.posterPath.length > 250 || (row.notes?.length ?? 0) > 6000 || keys.has(row.key)) {
            throw new Error('Invalid or duplicate backup entry');
        }
        keys.add(row.key);
        return row;
    }) as WatchlistItem[];
}

export function importWatchlistPatch(items: WatchlistItem[], incoming: WatchlistItem[]) {
    const existing = new Set(items.map(item => item.key));
    const patch: WatchlistPatch = {};
    let position = items.at(-1)?.position ?? -1;
    for (const item of incoming) {
        if (existing.has(item.key)) {
            if (item.media_type) continue;
            const current = items.find(saved => saved.key === item.key);
            if (current?.movieId === item.movieId && current.title === item.title && current.posterPath === item.posterPath) continue;
        }
        let key = item.key;
        if (existing.has(key)) {
            let suffix = 1;
            while (existing.has(key + '-' + suffix)) suffix += 1;
            key += '-' + suffix;
        }
        existing.add(key);
        patch[key] = { ...item, key, position: ++position };
    }
    return Object.keys(patch).length ? patch : undefined;
}

export function applyWatchlistPatch(items: WatchlistItem[], patch: WatchlistPatch) {
    const byKey = new Map(items.map(item => [item.key, item]));
    for (const [key, change] of Object.entries(patch)) {
        if (!change) byKey.delete(key);
        else if ('movieId' in change) byKey.set(key, change);
        else {
            const item = byKey.get(key);
            if (item) byKey.set(key, { ...item, position: change.position });
        }
    }
    return [...byKey.values()].sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
}

export function compactWatchlistPatch(older: WatchlistPatch, newer: WatchlistPatch) {
    const result = { ...older };
    for (const [key, change] of Object.entries(newer)) {
        const prior = result[key];
        result[key] = change && !('movieId' in change) && prior && 'movieId' in prior
            ? { ...prior, ...change }
            : change;
    }
    return result;
}

export function reorderPatch(items: WatchlistItem[], desired: WatchlistItem[]) {
    const remaining = new Map(items.map(item => [item.key, item]));
    const ordered = desired.flatMap(item => {
        const current = remaining.get(item.key);
        if (!current) return [];
        remaining.delete(item.key);
        return [current];
    });
    const patch: WatchlistPatch = {};
    [...ordered, ...remaining.values()].forEach((item, position) => {
        if (item.position !== position) patch[item.key] = { position };
    });
    return Object.keys(patch).length ? patch : undefined;
}
