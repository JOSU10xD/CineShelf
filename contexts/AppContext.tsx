import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useWatchlist } from '../hooks/useWatchlist';
import { TMDBSearchResult } from '../types/tmdb';

type SearchState = { query: string; results: TMDBSearchResult[]; selectedMovie: TMDBSearchResult | null };
const initialSearch: SearchState = { query: '', results: [], selectedMovie: null };
const SearchContext = createContext<{
    searchState: SearchState;
    updateSearchState: (updates: Partial<SearchState>) => void;
} | null>(null);

type Watchlist = ReturnType<typeof useWatchlist>;
const WatchlistContext = createContext<(Pick<Watchlist, 'watchlist' | 'loading' | 'status' | 'removeEntry' | 'importWatchlist'> & {
    addToWatchlist: (movie: TMDBSearchResult) => Promise<void>;
    removeFromWatchlist: Watchlist['removeMovieFromWatchlist'];
    reorderWatchlist: Watchlist['updateWatchlistOrder'];
}) | null>(null);

export function useApp() {
    const context = useContext(WatchlistContext);
    if (!context) throw new Error('AppProvider is missing');
    return context;
}

export function useSearchState() {
    const context = useContext(SearchContext);
    if (!context) throw new Error('AppProvider is missing');
    return context;
}

function SearchProvider({ children, uid }: { children: React.ReactNode; uid?: string }) {
    const [saved, setSaved] = useState<{ uid?: string; search: SearchState }>();
    const searchState = saved?.uid === uid && saved ? saved.search : initialSearch;
    const updateSearchState = useCallback((updates: Partial<SearchState>) => {
        setSaved(current => ({ uid, search: { ...(current?.uid === uid && current ? current.search : initialSearch), ...updates } }));
    }, [uid]);
    const value = useMemo(() => ({ searchState, updateSearchState }), [searchState, updateSearchState]);
    return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
    const { user } = useAuth();
    const { watchlist, loading, status, importWatchlist, addMovieToWatchlist, removeMovieFromWatchlist, removeEntry, updateWatchlistOrder } = useWatchlist(user?.uid);
    const addToWatchlist = useCallback((movie: TMDBSearchResult) => addMovieToWatchlist({
        id: movie.id,
        title: movie.title || movie.name || 'Unknown Title',
        poster_path: movie.poster_path || '',
        media_type: movie.media_type,
        release_date: movie.release_date,
        first_air_date: movie.first_air_date,
        vote_average: movie.vote_average,
    }), [addMovieToWatchlist]);
    const value = useMemo(() => ({
        watchlist, loading, status, importWatchlist, addToWatchlist, removeEntry,
        removeFromWatchlist: removeMovieFromWatchlist, reorderWatchlist: updateWatchlistOrder,
    }), [watchlist, loading, status, addToWatchlist, removeEntry, removeMovieFromWatchlist, updateWatchlistOrder]);

    return (
        <WatchlistContext.Provider value={value}>
            <SearchProvider uid={user?.uid}>{children}</SearchProvider>
        </WatchlistContext.Provider>
    );
}
