import axios from 'axios';
import NodeCache from 'node-cache';

export type MediaType = 'movie' | 'tv';
export interface TmdbMedia {
    id: number;
    title?: string;
    name?: string;
    original_title?: string;
    original_name?: string;
    original_language?: string;
    release_date?: string;
    first_air_date?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
    media_type?: MediaType;
    adult?: boolean;
    genre_ids?: number[];
    vote_count?: number;
    vote_average?: number;
    overview?: string;
    job?: string;
}

const cache = new NodeCache({ stdTTL: 900, maxKeys: 220, useClones: false });
const client = axios.create({ baseURL: 'https://api.themoviedb.org/3', timeout: 5500 });
let retryAfter = 0;

async function request<T>(path: string, params: object = {}, signal?: AbortSignal): Promise<T> {
    const key = JSON.stringify([path, params]);
    const cached = cache.get<T>(key);
    if (cached) return cached;
    if (!process.env.TMDB_API_KEY) throw new Error('TMDb unavailable');
    if (Date.now() < retryAfter) throw new MetadataError(429, 'METADATA_RATE_LIMIT', Math.ceil((retryAfter - Date.now()) / 1000));
    try {
        const response = await client.get<T>(path, {
            params: { api_key: process.env.TMDB_API_KEY, language: 'en-US', ...params },
            signal,
        });
        if (cache.keys().length >= 220) cache.del(cache.keys()[0]);
        cache.set(key, response.data);
        return response.data;
    } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 429) {
            const header = String(error.response.headers['retry-after'] ?? '10');
            const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
            retryAfter = Date.now() + (Number.isFinite(delay) ? Math.max(1000, delay) : 10_000);
        }
        throw metadataError(error, /^\/(movie|tv)\/[1-9]\d{0,11}$/.test(path));
    }
}

export class MetadataError extends Error {
    constructor(public status: number, public code: string, public retrySeconds?: number) { super(code); }
}

export function metadataError(error: unknown, title: boolean): MetadataError {
    if (error instanceof MetadataError) return error;
    if (!axios.isAxiosError(error)) return new MetadataError(503, 'METADATA_UNAVAILABLE');
    const status = error.response?.status;
    if (title && status === 404 && error.response?.data?.status_code === 34) return new MetadataError(404, 'TITLE_NOT_FOUND');
    if (status === 401 || status === 403) return new MetadataError(502, 'METADATA_AUTHORIZATION');
    if (status === 429) return new MetadataError(429, 'METADATA_RATE_LIMIT', Math.max(1, Math.ceil((retryAfter - Date.now()) / 1000)));
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return new MetadataError(504, 'METADATA_TIMEOUT');
    return new MetadataError(502, status ? 'METADATA_UPSTREAM' : 'METADATA_NETWORK');
}

export const tmdbService = {
    discover: (type: MediaType, filters: object, signal?: AbortSignal) =>
        request<{ results: TmdbMedia[]; total_pages: number }>(`/discover/${type}`, {
            include_adult: false, ...(type === 'movie' ? { include_video: false } : {}),
            sort_by: 'popularity.desc', ...filters,
        }, signal),
    search: (type: MediaType, query: string, signal?: AbortSignal) =>
        request<{ results: TmdbMedia[] }>(`/search/${type}`, { query, include_adult: false }, signal),
    similar: (type: MediaType, id: number, signal?: AbortSignal) =>
        request<{ results: TmdbMedia[] }>(`/${type}/${id}/recommendations`, { page: 1 }, signal),
    searchPeople: (query: string, signal?: AbortSignal) =>
        request<{ results: { id: number; name: string; original_name?: string; adult?: boolean }[] }>('/search/person', {
            query, include_adult: false,
        }, signal),
    credits: (id: number, signal?: AbortSignal) =>
        request<{ cast: TmdbMedia[]; crew: TmdbMedia[] }>(`/person/${id}/combined_credits`, {}, signal),
    appMetadata: (path: string, query?: string) => {
        if (path === 'search/multi' && query) return request('/search/multi', { query, include_adult: false });
        if (path === 'trending/all/week') return request('/trending/all/week');
        if (path === 'discover/movie') return request('/discover/movie', { sort_by: 'popularity.desc', include_adult: false });
        if (path === 'genre/movie/list') return request('/genre/movie/list');
        if (/^(movie|tv)\/[1-9]\d{0,11}$/.test(path)) return request('/' + path, {
            append_to_response: 'credits,images', include_image_language: 'en,null',
        });
        return undefined;
    },
    healthCheck: async () => {
        try {
            await request('/configuration');
            return true;
        } catch {
            return false;
        }
    },
};
