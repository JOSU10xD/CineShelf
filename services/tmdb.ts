// services/tmdb.ts
import axios from 'axios';
import { Platform } from 'react-native';
import { isMediaId, isMediaType, mediaKey } from './mediaIdentity';
import { TMDBMovie, TMDBSearchResult } from '../types/tmdb';
import { updateLocalRecord } from './localRecord';

const API_KEY = process.env.EXPO_PUBLIC_TMDB_API_KEY;
const ACCESS_TOKEN = process.env.EXPO_PUBLIC_TMDB_ACCESS_TOKEN;
const BASE_URL = 'https://api.themoviedb.org/3';

const localHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
const backend = process.env.EXPO_PUBLIC_API_BASE_URL || `http://${localHost}:8080/api/v1`;
const api = axios.create({
  baseURL: API_KEY || ACCESS_TOKEN ? BASE_URL : backend.replace(/\/$/, '') + '/metadata',
  headers: {
    // If ACCESS_TOKEN is not set, the API_KEY will still be sent as query param below.
    Authorization: ACCESS_TOKEN ? `Bearer ${ACCESS_TOKEN}` : undefined,
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});

function supportedMedia(items: TMDBSearchResult[]) {
  if (!Array.isArray(items)) throw new Error('Invalid metadata results');
  const keyed = new Map<string, TMDBSearchResult>();
  for (const item of items) if (isMediaType(item.media_type) && !(item as TMDBSearchResult & { adult?: boolean }).adult) keyed.set(mediaKey(item.media_type, item.id), item);
  return [...keyed.values()];
}

type DetailsError = 'invalid' | 'not-found' | 'proxy' | 'malformed' | 'authorization' | 'rate-limit' | 'timeout' | 'network' | 'cancelled' | 'unavailable';
type CachedDetails = { savedAt: number; title: TMDBMovie };
const maxDetails = 32;
const detailsTtl = 12 * 60 * 60 * 1000;
const summaries = new Map<string, TMDBSearchResult>();

export function rememberTitle(title: TMDBSearchResult) {
  if (!isMediaType(title.media_type) || !isMediaId(String(title.id))) return;
  const key = mediaKey(title.media_type, title.id);
  summaries.delete(key);
  summaries.set(key, title);
  if (summaries.size > 24) {
    const oldest = summaries.keys().next().value;
    if (oldest) summaries.delete(oldest);
  }
}

export function titleSummary(type: string, id: string) {
  return isMediaType(type) ? summaries.get(mediaKey(type, id)) : undefined;
}
const updateDetails = (update: (entries: Record<string, CachedDetails>) => Record<string, CachedDetails>) =>
  updateLocalRecord<Record<string, CachedDetails>>('@cineshelf/v1/title-details', async () => ({}), update);

export function detailsError(error: unknown): DetailsError {
  if (axios.isCancel(error)) return 'cancelled';
  if (!axios.isAxiosError(error)) return 'malformed';
  if (!error.response) return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' ? 'timeout' : 'network';
  const { status, data } = error.response;
  if (status === 404) return data?.code === 'TITLE_NOT_FOUND' || ((API_KEY || ACCESS_TOKEN) && data?.status_code === 34)
    ? 'not-found' : 'proxy';
  if (status === 401 || status === 403 || data?.code === 'METADATA_AUTHORIZATION') return 'authorization';
  if (status === 429) return 'rate-limit';
  if (status === 504) return 'timeout';
  if (data?.code === 'METADATA_MALFORMED') return 'malformed';
  if (data?.code === 'METADATA_NETWORK') return 'network';
  return 'unavailable';
}

export const tmdbService = {
  searchMovies: async (query: string, signal?: AbortSignal): Promise<TMDBSearchResult[]> => {
    const response = await api.get('/search/multi', {
      signal,
      params: { api_key: API_KEY, query, include_adult: false },
    });
    return supportedMedia(response.data.results);
  },

  readMovieDetails: async (id: string, type: string) => {
    if (!isMediaId(id) || !isMediaType(type)) return;
    return (await updateDetails(entries => entries).catch(() => ({} as Record<string, CachedDetails>)))[mediaKey(type, id)];
  },

  getMovieDetails: async (id: string, type: string, signal?: AbortSignal): Promise<{ title: TMDBMovie } | { error: DetailsError }> => {
    if (!isMediaType(type) || !isMediaId(id)) return { error: 'invalid' };
    try {
      const response = await api.get(`/${type}/${id}`, {
        signal,
        params: {
          api_key: API_KEY,
          append_to_response: 'credits,images',
        },
      });
      const data = response.data;
      const name = type === 'tv' ? data?.name : data?.title;
      if (data?.id !== Number(id) || typeof name !== 'string' || !name.trim()) return { error: 'malformed' };
      const title: TMDBMovie = {
        id: data.id, media_type: type, title: type === 'movie' ? name : undefined, name: type === 'tv' ? name : undefined,
        overview: typeof data.overview === 'string' ? data.overview : '',
        release_date: typeof data.release_date === 'string' ? data.release_date : undefined,
        first_air_date: typeof data.first_air_date === 'string' ? data.first_air_date : undefined,
        poster_path: imagePath(data.poster_path), backdrop_path: imagePath(data.backdrop_path),
        vote_average: typeof data.vote_average === 'number' ? data.vote_average : 0,
        runtime: typeof data.runtime === 'number' ? data.runtime : undefined,
        episode_run_time: Array.isArray(data.episode_run_time) ? data.episode_run_time.filter((value: unknown) => typeof value === 'number').slice(0, 1) : undefined,
        genres: Array.isArray(data.genres) ? data.genres.filter((genre: { id?: unknown; name?: unknown } | null) =>
          genre && Number.isSafeInteger(genre.id) && typeof genre.name === 'string').slice(0, 8) : [],
        credits: { cast: Array.isArray(data.credits?.cast) ? data.credits.cast
          .filter((person: Record<string, unknown> | null) =>
            person && Number.isSafeInteger(person.id) && typeof person.name === 'string')
          .slice(0, 12).map((person: NonNullable<TMDBMovie['credits']>['cast'][number]) => ({
            id: person.id, name: person.name, character: typeof person.character === 'string' ? person.character : '',
            profile_path: imagePath(person.profile_path),
          })) : [] },
        images: { backdrops: Array.isArray(data.images?.backdrops) ? data.images.backdrops
          .map((image: { file_path?: unknown } | null) => imagePath(image?.file_path))
          .filter(Boolean).slice(0, 24).map((file_path: string) => ({ file_path })) : [] },
      };
      if (signal?.aborted) return { error: 'cancelled' };
      const key = mediaKey(type, id);
      void updateDetails(entries => {
        const next = { ...entries };
        delete next[key];
        next[key] = { title, savedAt: Date.now() };
        return Object.fromEntries(Object.entries(next).slice(-maxDetails));
      }).catch(() => {});
      return { title };
    } catch (error) {
      const reason = detailsError(error);
      if (reason === 'not-found') void updateDetails(entries => {
        const { [mediaKey(type, id)]: removed, ...remaining } = entries;
        return removed ? remaining : entries;
      }).catch(() => {});
      return { error: reason };
    }
  },

  getSuggestions: async (query: string, signal?: AbortSignal): Promise<TMDBSearchResult[]> => {
    if (!query || query.length < 2) return [];

    try {
      const response = await api.get('/search/multi', {
        signal,
        params: {
          api_key: API_KEY,
          query: query,
          include_adult: false,
          page: 1,
        },
      });
      return supportedMedia(response.data.results).slice(0, 5);
    } catch (error) {
      return [];
    }
  },

  // New: Trending / Popular Now (all media types)
  getTrendingNow: async (): Promise<TMDBSearchResult[]> => {
    try {
      const response = await api.get('/trending/all/week', {
        params: { api_key: API_KEY },
      });
      return supportedMedia(response.data.results);
    } catch (error) {
      return [];
    }
  },

  // New: Popular all time (we use discover movie sorted by popularity desc - can be adjusted)
  getPopularAllTime: async (): Promise<TMDBSearchResult[]> => {
    try {
      // discover/movie sorted by popularity. You can tune filters (year, vote_count, etc.)
      const response = await api.get('/discover/movie', {
        params: {
          api_key: API_KEY,
          sort_by: 'popularity.desc',
          page: 1,
        },
      });
      // Map to TMDBSearchResult shape (movies only)
      return response.data.results.map((m: any) => ({
        id: m.id,
        title: m.title,
        name: m.name,
        poster_path: m.poster_path,
        media_type: 'movie',
        release_date: m.release_date,
        vote_average: m.vote_average,
      }));
    } catch (error) {
      return [];
    }
  },

  getGenres: async (): Promise<{ id: number; name: string }[]> => {
    try {
      const response = await api.get('/genre/movie/list', {
        params: { api_key: API_KEY },
      });
      return response.data.genres;
    } catch (error) {
      return [];
    }
  },
};

export function imagePath(value: unknown): string | null {
  return typeof value === 'string' && /^\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(value) ? value : null;
}

export function detailsAreFresh(savedAt: number) {
  return Date.now() - savedAt < detailsTtl;
}
