// services/tmdb.ts
import axios from 'axios';
import { Platform } from 'react-native';
import { isMediaType, mediaKey } from './mediaIdentity';
import { TMDBMovie, TMDBSearchResult } from '../types/tmdb';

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
  const keyed = new Map<string, TMDBSearchResult>();
  for (const item of items) if (isMediaType(item.media_type) && !(item as TMDBSearchResult & { adult?: boolean }).adult) keyed.set(mediaKey(item.media_type, item.id), item);
  return [...keyed.values()];
}

export const tmdbService = {
  searchMovies: async (query: string, signal?: AbortSignal): Promise<TMDBSearchResult[]> => {
    const response = await api.get('/search/multi', {
      signal,
      params: { api_key: API_KEY, query, include_adult: false },
    });
    return supportedMedia(response.data.results);
  },

  getMovieDetails: async (id: string, type: string = 'movie', signal?: AbortSignal): Promise<TMDBMovie | null> => {
    if (!isMediaType(type) || !/^\d+$/.test(id)) return null;
    try {
      const response = await api.get(`/${type}/${id}`, {
        signal,
        params: {
          api_key: API_KEY,
          append_to_response: 'credits,images',
        },
      });
      return response.data;
    } catch (error) {
      return null;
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