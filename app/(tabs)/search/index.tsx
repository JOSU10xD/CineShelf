import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Keyboard,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from '../../../components/GlassSurface';
import { ImageWithFallback } from '../../../components/ImageWithFallback';
import {
    ObsidianBookmarkButton,
    ObsidianHeader,
    ObsidianPressable,
    obsidian,
    useRailClearance,
} from '../../../components/ObsidianUI';
import { useApp, useSearchState } from '../../../contexts/AppContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { isMediaType, mediaKey } from '../../../services/mediaIdentity';
import { rememberTitle, tmdbService } from '../../../services/tmdb';
import { TMDBSearchResult } from '../../../types/tmdb';

const RECENTS_KEY = '@cineshelf/v1/recent_searches';
const MAX_RECENTS = 6;

export default function SearchScreen() {
    const { searchState, updateSearchState } = useSearchState();
    const [query, setQuery] = useState(searchState.query);
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [notice, setNotice] = useState('');
    const [inputFocus, setInputFocus] = useState(false);
    const [dropdownOpen, setDropdownOpen] = useState(true);
    const [recents, setRecents] = useState<string[]>([]);
    const [retry, setRetry] = useState(0);

    const focused = useIsFocused();
    const insets = useSafeAreaInsets();
    const { watchlist, addToWatchlist, removeFromWatchlist } = useApp();
    const { theme: { colors }, reducedMotion } = useTheme();
    const clearance = useRailClearance();
    const router = useRouter();
    const pending = useRef(new Set<string>());
    const inputRef = useRef<TextInput>(null);
    const term = query.trim();

    useEffect(() => {
        if (searchState.query && searchState.query !== query && !inputFocus) {
            setQuery(searchState.query);
        }
    }, [searchState.query]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        let active = true;
        void AsyncStorage.getItem(RECENTS_KEY).then(raw => {
            if (!active || !raw) return;
            try {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) setRecents(parsed.filter(x => typeof x === 'string'));
            } catch {
                // Ignore corrupt recent search payload
            }
        }).catch(() => {});
        return () => { active = false; };
    }, []);

    const recordRecent = useCallback((value: string) => {
        const clean = value.trim();
        if (clean.length < 2) return;
        setRecents(prev => {
            const next = [clean, ...prev.filter(item => item.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENTS);
            void AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(next)).catch(() => {});
            return next;
        });
    }, []);

    useEffect(() => {
        if (!focused || term.length < 2) {
            setLoading(false);
            return;
        }
        const controller = new AbortController();
        setLoading(true);
        const timer = setTimeout(() => {
            if (controller.signal.aborted) return;
            setFailed(false);
            void tmdbService.searchMovies(term, controller.signal).then(
                results => {
                    if (!controller.signal.aborted) {
                        updateSearchState({ results, query: term });
                    }
                },
                () => {
                    if (!controller.signal.aborted) setFailed(true);
                },
            ).finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        }, 280);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [focused, term, retry, updateSearchState]);

    const saved = useMemo(() => {
        return watchlist.flatMap(item => {
            const type = item.media_type;
            if (!isMediaType(type) || (term && !item.title.toLowerCase().includes(term.toLowerCase()))) return [];
            const result: TMDBSearchResult = {
                id: Number(item.movieId),
                title: item.title,
                media_type: type,
                poster_path: item.posterPath ?? null,
                first_air_date: item.first_air_date,
                release_date: item.release_date,
                vote_average: item.vote_average ?? 0,
            };
            return [result];
        });
    }, [watchlist, term]);

    // Keep previous matching results visible while new query refreshes to prevent layout jump or flicker
    const results = useMemo(() => {
        if (!term) return saved;
        if (searchState.query === term) return searchState.results;
        const staleMatches = searchState.results.filter(item =>
            (item.title || item.name || '').toLowerCase().includes(term.toLowerCase()),
        );
        return staleMatches.length ? staleMatches : saved;
    }, [term, searchState.query, searchState.results, saved]);

    const toggle = async (item: TMDBSearchResult, selected: boolean) => {
        const id = mediaKey(item.media_type, item.id);
        if (pending.current.has(id)) return;
        pending.current.add(id);
        try {
            if (selected) await removeFromWatchlist(item.id, item.media_type);
            else await addToWatchlist(item);
            setNotice(selected ? 'Removed from Watchlist' : 'Saved to Watchlist');
        } catch {
            setNotice('Could not save the Watchlist change.');
        } finally {
            pending.current.delete(id);
        }
    };

    const openTitle = (item: TMDBSearchResult) => {
        if (term.length >= 2) recordRecent(term);
        Keyboard.dismiss();
        rememberTitle(item);
        router.push({ pathname: '/search/title/[id]', params: { id: String(item.id), type: item.media_type } });
    };

    const watchlistKeys = useMemo(() => new Set(watchlist.map(entry => entry.key)), [watchlist]);

    return (
        <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
            <ObsidianHeader
                title="Search"
                right={
                    !dropdownOpen ? (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Show suggestions"
                            onPress={() => setDropdownOpen(true)}
                            style={styles.collapseBtn}
                        >
                            <Text style={{ color: colors.secondary, fontSize: 12.5, fontWeight: '600' }}>Suggestions</Text>
                        </Pressable>
                    ) : undefined
                }
            />

            <View
                style={[
                    styles.field,
                    {
                        backgroundColor: colors.card,
                        borderColor: inputFocus ? colors.rim : colors.border,
                    },
                ]}
            >
                <Ionicons name="search-outline" size={18} color={inputFocus ? colors.primary : colors.secondary} />
                <TextInput
                    ref={inputRef}
                    accessibilityLabel="Search films and series"
                    style={[
                        styles.input,
                        { color: colors.text },
                        Platform.OS === 'web' && ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as object),
                    ]}
                    placeholder="Films, series, or titles"
                    placeholderTextColor={colors.secondary}
                    value={query}
                    maxLength={160}
                    onChangeText={value => {
                        setQuery(value);
                        setFailed(false);
                        setDropdownOpen(true);
                        if (!value.trim()) updateSearchState({ query: '', results: [] });
                    }}
                    onFocus={() => {
                        setInputFocus(true);
                        setDropdownOpen(true);
                    }}
                    onBlur={() => setInputFocus(false)}
                    onSubmitEditing={() => {
                        if (term.length >= 2) recordRecent(term);
                        Keyboard.dismiss();
                        setRetry(value => value + 1);
                    }}
                    returnKeyType="search"
                />
                {loading && <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 4 }} />}
                {!!query && (
                    <Pressable
                        style={styles.target}
                        accessibilityLabel="Clear search"
                        accessibilityRole="button"
                        onPress={() => {
                            setQuery('');
                            setFailed(false);
                            updateSearchState({ query: '', results: [] });
                            inputRef.current?.focus();
                        }}
                    >
                        <Ionicons name="close-circle" size={18} color={colors.secondary} />
                    </Pressable>
                )}
            </View>

            {!!notice && (
                <Text accessibilityLiveRegion="polite" style={[styles.status, { color: colors.secondary }]}>
                    {notice}
                </Text>
            )}
            {failed && (
                <Text accessibilityLiveRegion="polite" style={[styles.status, { color: colors.secondary }]}>
                    Search is temporarily unavailable. Showing saved matches.
                </Text>
            )}

            {dropdownOpen && (
                <Animated.View
                    entering={reducedMotion ? undefined : FadeIn.duration(160)}
                    exiting={reducedMotion ? undefined : FadeOut.duration(120)}
                    layout={reducedMotion ? undefined : LinearTransition.springify().damping(24).stiffness(300)}
                    style={styles.dropdownWrap}
                >
                    <GlassSurface sweep style={[styles.dropdown, { marginBottom: clearance }]}>
                        {!term && recents.length > 0 && (
                            <View style={[styles.recentsSection, { borderBottomColor: colors.border }]}>
                                <View style={styles.dropdownHead}>
                                    <Text style={[styles.dropdownEyebrow, { color: colors.secondary }]}>RECENT</Text>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel="Clear recent searches"
                                        onPress={() => {
                                            setRecents([]);
                                            void AsyncStorage.removeItem(RECENTS_KEY).catch(() => {});
                                        }}
                                        hitSlop={8}
                                    >
                                        <Text style={{ color: colors.secondary, fontSize: 11.5 }}>Clear</Text>
                                    </Pressable>
                                </View>
                                <View style={styles.recentChips}>
                                    {recents.map(item => (
                                        <ObsidianPressable
                                            key={item}
                                            onPress={() => {
                                                setQuery(item);
                                                setDropdownOpen(true);
                                            }}
                                            style={[
                                                styles.recentChip,
                                                { backgroundColor: colors.elevated, borderColor: colors.border },
                                            ]}
                                        >
                                            <Ionicons name="time-outline" size={13} color={colors.secondary} />
                                            <Text style={[styles.recentText, { color: colors.text }]}>{item}</Text>
                                        </ObsidianPressable>
                                    ))}
                                </View>
                            </View>
                        )}

                        <View style={[styles.dropdownHead, { borderBottomColor: colors.border, backgroundColor: colors.elevated + '66' }]}>
                            <Text accessibilityRole="header" style={[styles.dropdownEyebrow, { color: colors.secondary }]}>
                                {term ? 'SUGGESTIONS' : 'SAVED TITLES'}
                            </Text>
                            <View style={styles.headRight}>
                                <Text style={[styles.countText, { color: colors.secondary }]}>
                                    {results.length} {results.length === 1 ? 'title' : 'titles'}
                                </Text>
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="Dismiss suggestions"
                                    onPress={() => {
                                        Keyboard.dismiss();
                                        setDropdownOpen(false);
                                    }}
                                    hitSlop={8}
                                    style={styles.dismissBtn}
                                >
                                    <Ionicons name="chevron-up" size={16} color={colors.secondary} />
                                </Pressable>
                            </View>
                        </View>

                        <FlatList
                            data={results}
                            keyboardShouldPersistTaps="handled"
                            keyExtractor={item => mediaKey(item.media_type, item.id)}
                            initialNumToRender={8}
                            windowSize={5}
                            showsVerticalScrollIndicator={false}
                            ListEmptyComponent={
                                <View style={styles.emptyBox}>
                                    <Text style={{ color: colors.secondary, fontSize: 13.5 }}>
                                        {loading
                                            ? 'Searching catalog…'
                                            : term.length >= 2
                                                ? 'No films or series matched.'
                                                : 'Start typing a film or series title.'}
                                    </Text>
                                </View>
                            }
                            renderItem={({ item }) => {
                                const selected = watchlistKeys.has(mediaKey(item.media_type, item.id));
                                const title = item.title || item.name || 'Untitled';
                                const year = (item.release_date || item.first_air_date)?.slice(0, 4);
                                return (
                                    <View style={[styles.row, { borderBottomColor: colors.border }]}>
                                        <Pressable
                                            style={({ pressed }) => [styles.result, pressed && { opacity: 0.72 }]}
                                            accessibilityRole="button"
                                            onPress={() => openTitle(item)}
                                        >
                                            <ImageWithFallback
                                                source={{ uri: item.poster_path ? 'https://image.tmdb.org/t/p/w185' + item.poster_path : '' }}
                                                style={styles.poster}
                                            />
                                            <View style={styles.caption}>
                                                <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
                                                    {title}
                                                </Text>
                                                <Text style={[styles.meta, { color: colors.secondary }]}>
                                                    {[item.media_type === 'tv' ? 'Series' : 'Film', year].filter(Boolean).join(' · ')}
                                                </Text>
                                            </View>
                                        </Pressable>
                                        <ObsidianBookmarkButton
                                            compact
                                            saved={selected}
                                            label={`${selected ? 'Remove' : 'Save'} ${title}`}
                                            onPress={() => void toggle(item, selected)}
                                        />
                                    </View>
                                );
                            }}
                        />
                    </GlassSurface>
                </Animated.View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        paddingHorizontal: obsidian.gutter,
    },
    collapseBtn: {
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: 4,
    },
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 48,
        paddingHorizontal: 14,
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: obsidian.radiusMd,
        marginBottom: 10,
    },
    input: {
        flex: 1,
        fontSize: 15.5,
        paddingVertical: 10,
        minHeight: 44,
    },
    target: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: -8,
    },
    status: {
        marginBottom: 8,
        fontSize: 13,
        lineHeight: 18,
    },
    dropdownWrap: {
        flex: 1,
    },
    dropdown: {
        flexShrink: 1,
        borderRadius: obsidian.radiusLg,
    },
    recentsSection: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        paddingBottom: 10,
    },
    dropdownHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    dropdownEyebrow: {
        fontSize: 10.5,
        fontWeight: '600',
        letterSpacing: 1.1,
    },
    headRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    countText: {
        fontSize: 11.5,
        fontVariant: ['tabular-nums'],
    },
    dismissBtn: {
        minWidth: 28,
        minHeight: 28,
        alignItems: 'center',
        justifyContent: 'center',
    },
    recentChips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        paddingHorizontal: 14,
        paddingTop: 10,
    },
    recentChip: {
        minHeight: 34,
        paddingHorizontal: 10,
        borderRadius: obsidian.radiusSm,
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    recentText: {
        fontSize: 12.5,
        fontWeight: '500',
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: 8,
    },
    result: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 54,
    },
    poster: {
        width: 36,
        height: 54,
        borderRadius: 4,
    },
    caption: {
        flex: 1,
        gap: 3,
    },
    title: {
        fontSize: 15,
        lineHeight: 19,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    meta: {
        fontSize: 12,
        lineHeight: 16,
    },
    emptyBox: {
        padding: 24,
        alignItems: 'center',
    },
});
