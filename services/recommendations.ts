import axios from 'axios';
import type { UserProfile } from '../contexts/ProfileContext';
import { updateLocalRecord } from './localRecord';
import { isMediaType, mediaKey, MediaType } from './mediaIdentity';
import { recommendationApi } from './recommendationApi';

type Preferences = NonNullable<UserProfile['preferences']>;
export type MatchKind = 'verified_title' | 'strongest_plot_match' | 'possible_plot_match' | 'related' | 'discovery';

export interface RecommendationDiagnostics {
    provider: string;
    model?: string;
    durationMs: number;
    failureCategory?: string;
    fallbackUsed: boolean;
    strongCandidateFound: boolean;
}

export interface Recommendation {
    id: number;
    media_type: MediaType;
    title: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
    reason?: string;
    matchKind?: MatchKind;
}

export const MAX_SESSION_RECOMMENDATIONS = 90;

export interface RecommendationResult {
    fingerprint: string;
    savedAt: number;
    items: Recommendation[];
    notice?: string;
    nextCursor?: number | null;
    hasMore?: boolean;
    diagnostics?: RecommendationDiagnostics;
    degraded?: boolean;
}

type Cache = {
    result?: RecommendationResult;
    pending?: { id: string; startedAt: number; retryAt?: number; attempts?: number };
};

const ttl = 12 * 60 * 60 * 1000;
const active = new Map<string, { id: string; controller: AbortController; promise: Promise<Cache['result']> }>();
const activeMore = new Map<string, { id: string; cursor: number; controller: AbortController; promise: Promise<Cache['result']> }>();

function canonical(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(canonical);
    if (!value || typeof value !== 'object') return typeof value === 'string' ? value.trim() : value;
    return Object.fromEntries(
        Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, current]) => [key, canonical(current)]),
    );
}

function requestPreferences(preferences?: Preferences) {
    if (preferences?.mode === 'manual') {
        return {
            manualGenres: [...new Set(preferences.manualGenres ?? [])].sort((a, b) => a - b),
            manualMoods: [...new Set(preferences.manualMoods ?? [])].sort(),
        };
    }
    return { lastParsedConstraints: preferences?.lastParsedConstraints };
}

export function recommendationFingerprint(preferences?: Preferences) {
    return JSON.stringify([preferences?.mode, canonical(requestPreferences(preferences))]);
}

const updateCache = (uid: string, update: (cache: Cache) => Cache) =>
    updateLocalRecord<Cache>(`@cineshelf/v2/recommendations/${uid}`, async () => ({}), update);

export async function readRecommendations(uid: string) {
    return (await updateCache(uid, cache => cache)).result;
}

export function cancelRecommendations(uid: string) {
    const entry = active.get(uid);
    entry?.controller.abort();
    active.delete(uid);
    const more = activeMore.get(uid);
    more?.controller.abort();
    activeMore.delete(uid);
}

function resultItems(items: unknown, limit = 40): Recommendation[] {
    if (!Array.isArray(items)) throw new Error('Invalid recommendation response');
    const unique = new Map<string, Recommendation>();
    for (const item of items) {
        if (!isMediaType(item?.media_type) || !Number.isSafeInteger(item.id) || typeof item.title !== 'string') continue;
        unique.set(mediaKey(item.media_type, item.id), item);
        if (unique.size >= limit) break;
    }
    if (items.length > 0 && !unique.size) throw new Error('Invalid recommendation items');
    return [...unique.values()];
}

export function mergeRecommendationPages(
    existing: Recommendation[],
    incoming: Recommendation[],
    maxItems = MAX_SESSION_RECOMMENDATIONS,
): Recommendation[] {
    const unique = new Map<string, Recommendation>();
    for (const item of existing) {
        if (!isMediaType(item?.media_type) || !Number.isSafeInteger(item.id)) continue;
        unique.set(mediaKey(item.media_type, item.id), item);
        if (unique.size >= maxItems) return [...unique.values()];
    }
    for (const item of incoming) {
        if (!isMediaType(item?.media_type) || !Number.isSafeInteger(item.id)) continue;
        const k = mediaKey(item.media_type, item.id);
        if (!unique.has(k)) {
            unique.set(k, item);
            if (unique.size >= maxItems) break;
        }
    }
    return [...unique.values()];
}

export function loadRecommendations(uid: string, preferences?: Preferences, refresh = false) {
    const id = recommendationFingerprint(preferences);
    const previous = active.get(uid);
    if (previous?.id === id) return previous.promise;
    previous?.controller.abort();
    const prevMore = activeMore.get(uid);
    prevMore?.controller.abort();
    activeMore.delete(uid);

    const controller = new AbortController();
    const { signal } = controller;

    const promise = (async () => {
        const saved = await updateCache(uid, cache => cache);
        if (signal.aborted) return;
        const isDegradedCache = Boolean(saved.result?.degraded || saved.result?.diagnostics?.fallbackUsed);
        if (!refresh && saved.result?.fingerprint === id && saved.pending?.id !== id &&
            Date.now() - saved.result.savedAt < (isDegradedCache ? 30_000 : ttl)) return saved.result;
        if (!preferences && uid.startsWith('guest_')) return saved.result;
        if (!refresh && saved.pending?.id === id && (saved.pending.retryAt ?? 0) > Date.now()) {
            throw new Error('Recommendation retry delayed');
        }
        const attempts = (saved.pending?.id === id ? saved.pending.attempts ?? 0 : 0) + 1;
        await updateCache(uid, cache => ({ ...cache, pending: { id, startedAt: Date.now(), attempts } }));
        if (signal.aborted) return;
        let response;
        let items: Recommendation[];
        try {
            response = preferences
                ? await recommendationApi.recommend(uid, preferences.mode, refresh, requestPreferences(preferences), signal, 1)
                : await recommendationApi.getRecommendations(uid, signal);
            if (signal.aborted) return;
            items = resultItems(response?.items);
        } catch (error) {
            if (!signal.aborted) {
                const header = axios.isAxiosError(error) ? error.response?.headers['retry-after'] : undefined;
                const wait = typeof header === 'string'
                    ? (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()) : 0;
                const retryAt = Date.now() + Math.max(Number.isFinite(wait) ? wait : 0, Math.min(60_000, 2000 * 2 ** Math.min(attempts, 5)));
                await updateCache(uid, cache => signal.aborted || cache.pending?.id !== id
                    ? cache : { ...cache, pending: { ...cache.pending, retryAt } });
            }
            throw error;
        }
        const notice = typeof response?.notice === 'string' ? response.notice : undefined;
        const nextCursor = typeof response?.nextCursor === 'number' ? response.nextCursor : null;
        const hasMore = Boolean(response?.hasMore && nextCursor && items.length < MAX_SESSION_RECOMMENDATIONS);
        const diagnostics = response?.diagnostics && typeof response.diagnostics === 'object'
            ? (response.diagnostics as RecommendationDiagnostics)
            : undefined;
        const degraded = Boolean(diagnostics?.fallbackUsed || preferences?.lastParsedConstraints?.fallback);
        const result: RecommendationResult = {
            fingerprint: id,
            items,
            notice,
            savedAt: Date.now(),
            nextCursor,
            hasMore,
            ...(diagnostics ? { diagnostics } : {}),
            ...(degraded ? { degraded } : {}),
        };
        await updateCache(uid, cache => {
            if (signal.aborted || cache.pending?.id !== id) return cache;
            if (degraded) return {};
            return { result: !items.length && !notice && cache.result?.items.length ? cache.result : result };
        });
        return !items.length && !notice && saved.result?.items.length
            ? { ...saved.result, notice: 'No new titles matched your taste. Showing your previous picks.' }
            : result;
    })();
    const cleanup = () => {
        if (active.get(uid)?.controller === controller) active.delete(uid);
    };
    active.set(uid, { id, controller, promise });
    void promise.then(cleanup, cleanup);
    return promise;
}

export function loadMoreRecommendations(
    uid: string,
    preferences?: Preferences,
    maxItems = MAX_SESSION_RECOMMENDATIONS,
) {
    if (!preferences) return Promise.resolve(undefined);
    const id = recommendationFingerprint(preferences);
    const existingMore = activeMore.get(uid);
    if (existingMore?.id === id) return existingMore.promise;
    existingMore?.controller.abort();

    const controller = new AbortController();
    const { signal } = controller;

    const promise = (async () => {
        const saved = await updateCache(uid, cache => cache);
        if (signal.aborted) return;
        const current = saved.result;
        if (!current || current.fingerprint !== id) return current;
        if (!current.hasMore || !current.nextCursor || current.items.length >= maxItems) {
            return { ...current, hasMore: false, nextCursor: null };
        }
        const cursor = current.nextCursor;
        const response = await recommendationApi.recommend(
            uid,
            preferences.mode,
            false,
            requestPreferences(preferences),
            signal,
            cursor,
        );
        if (signal.aborted) return;
        const incoming = resultItems(response?.items, maxItems);
        const merged = mergeRecommendationPages(current.items, incoming, maxItems);
        const nextCursor = typeof response?.nextCursor === 'number' ? response.nextCursor : null;
        const hasMore = Boolean(response?.hasMore && nextCursor && merged.length < maxItems && incoming.length > 0);
        const updated: RecommendationResult = {
            ...current,
            items: merged,
            savedAt: Date.now(),
            nextCursor: hasMore ? nextCursor : null,
            hasMore,
        };
        await updateCache(uid, cache => {
            if (signal.aborted || cache.result?.fingerprint !== id) return cache;
            return { ...cache, result: updated };
        });
        return updated;
    })();

    const cleanup = () => {
        if (activeMore.get(uid)?.controller === controller) activeMore.delete(uid);
    };
    activeMore.set(uid, { id, cursor: 0, controller, promise });
    void promise.then(cleanup, cleanup);
    return promise;
}
