import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    AppState,
    Platform,
    Pressable,
    RefreshControl,
    StyleSheet,
    Text,
    View,
    useWindowDimensions,
} from 'react-native';
import Animated, {
    Extrapolation,
    interpolate,
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ImageWithFallback } from '../../../components/ImageWithFallback';
import {
    AmbientLightSpill,
    CinematicMatchCut,
    FilmGateReveal,
    KineticTypography,
} from '../../../components/ObsidianEffects';
import {
    ObsidianPressable,
    SpineMorphButton,
    obsidian,
    useRailClearance,
} from '../../../components/ObsidianUI';
import { useApp } from '../../../contexts/AppContext';
import { useProfile } from '../../../contexts/ProfileContext';
import { Theme, useTheme } from '../../../contexts/ThemeContext';
import { useAuth } from '../../../hooks/useAuth';
import { onAppActive } from '../../../services/lifecycle';
import { mediaKey } from '../../../services/mediaIdentity';
import {
    loadMoreRecommendations,
    loadRecommendations,
    MAX_SESSION_RECOMMENDATIONS,
    readRecommendations,
    Recommendation,
    recommendationFingerprint,
} from '../../../services/recommendations';
import { rememberTitle } from '../../../services/tmdb';

const empty: Recommendation[] = [];
const itemKey = (item: Recommendation) => mediaKey(item.media_type, item.id);
const HERO_HEIGHT = 364;

const PosterCard = memo(function PosterCard({
    item,
    onPress,
    theme,
    width,
}: {
    item: Recommendation;
    onPress: (item: Recommendation) => void;
    theme: Theme;
    width: number;
}) {
    return (
        <ObsidianPressable
            onPress={() => onPress(item)}
            accessibilityLabel={item.title}
            containerStyle={{ width }}
            style={styles.tile}
        >
            <View style={[styles.posterWrap, { borderColor: theme.colors.border }]}>
                <ImageWithFallback
                    source={{ uri: item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : '' }}
                    style={styles.art}
                />
            </View>
            <Text style={[styles.tileTitle, { color: theme.colors.text }]} numberOfLines={2}>
                {item.title}
            </Text>
            <Text style={[styles.tileMeta, { color: theme.colors.secondary }]} numberOfLines={1}>
                {item.media_type === 'tv' ? 'Series' : 'Film'}
            </Text>
        </ObsidianPressable>
    );
});

export default function DiscoverScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { user } = useAuth();
    const { watchlist } = useApp();
    const { profile, loading: profileLoading } = useProfile();
    const { theme, reducedMotion } = useTheme();
    const { width } = useWindowDimensions();
    const columns = width >= 920 ? 5 : width >= 640 ? 4 : 3;
    const tileWidth = Math.floor((width - obsidian.gutter * 2 - (columns - 1) * 12) / columns);
    const clearance = useRailClearance();

    const [filter, setFilter] = useState<'All' | 'Films' | 'Series'>('All');
    const filterIndex = filter === 'All' ? 0 : filter === 'Films' ? 1 : 2;
    const filterPillX = useSharedValue(0);
    useEffect(() => {
        const target = filterIndex * 74;
        filterPillX.value = reducedMotion ? target : withSpring(target, obsidian.springSnappy);
    }, [filterIndex, reducedMotion, filterPillX]);
    const filterPillStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: filterPillX.value }],
    }));
    const uid = user?.uid;
    const latest = useRef(profile?.preferences);
    useEffect(() => { latest.current = profile?.preferences; }, [profile?.preferences]);
    const fingerprint = recommendationFingerprint(profile?.preferences);
    const [view, setView] = useState<{
        uid?: string;
        items: Recommendation[];
        notice?: string;
        hasMore?: boolean;
        nextCursor?: number | null;
        degraded?: boolean;
    }>({ items: empty });
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [moreError, setMoreError] = useState('');
    const generation = useRef(0);
    const trigger = useRef<(refresh: boolean) => void>(() => {});
    const visible = view.uid === uid ? view : { items: empty };

    const scrollY = useSharedValue(0);
    const onScroll = useAnimatedScrollHandler(event => {
        scrollY.value = event.contentOffset.y;
    });

    const heroParallaxStyle = useAnimatedStyle(() => {
        if (reducedMotion) return {};
        const translateY = interpolate(scrollY.value, [-120, 0, HERO_HEIGHT], [-36, 0, 88], Extrapolation.CLAMP);
        const scale = interpolate(scrollY.value, [-140, 0], [1.08, 1], Extrapolation.CLAMP);
        return { transform: [{ translateY }, { scale }] };
    });

    const ordered = useMemo(() => {
        if (!watchlist.length) return visible.items;
        const saved = new Set(watchlist.map(item => item.key));
        const earlier: Recommendation[] = [];
        const later: Recommendation[] = [];
        for (const item of visible.items) {
            const pinnedMatch = item.matchKind === 'verified_title' ||
                item.matchKind === 'strongest_plot_match' ||
                item.matchKind === 'possible_plot_match' ||
                item.reason === 'Title verified on TMDb';
            (saved.has(itemKey(item)) && !pinnedMatch ? later : earlier).push(item);
        }
        return [...earlier, ...later];
    }, [visible.items, watchlist]);

    useFocusEffect(useCallback(() => {
        if (!uid || profileLoading || fingerprint !== recommendationFingerprint(latest.current)) return;
        const start = async (refresh: boolean) => {
            const token = ++generation.current;
            const current = () => generation.current === token;
            setLoading(true);
            setMoreError('');
            try {
                const cached = await readRecommendations(uid);
                if (!current()) return;
                if (cached?.items.length) setView({ uid, ...cached });
                if (!latest.current && !cached) {
                    setView({ uid, items: empty });
                    return;
                }
                const next = await loadRecommendations(uid, latest.current, refresh);
                if (current() && next) setView({ uid, ...next });
            } catch {
                if (current()) {
                    setView(previous => ({
                        uid,
                        items: previous.uid === uid ? previous.items : empty,
                        hasMore: previous.uid === uid ? previous.hasMore : false,
                        nextCursor: previous.uid === uid ? previous.nextCursor : null,
                        notice: 'Recommendations are temporarily unavailable. Try again in a moment.',
                    }));
                }
            } finally {
                if (current()) setLoading(false);
            }
        };
        trigger.current = refresh => { void start(refresh); };
        if (Platform.OS === 'web' || AppState.currentState !== 'background') void start(false);
        const removeLifecycle = onAppActive(() => { void start(false); });
        return () => {
            generation.current += 1;
            trigger.current = () => {};
            removeLifecycle();
        };
    }, [uid, fingerprint, profileLoading]));

    const open = useCallback((item: Recommendation) => {
        rememberTitle({ ...item, poster_path: item.poster_path ?? null, vote_average: 0 });
        router.push({ pathname: '/discover/title/[id]', params: { id: String(item.id), type: item.media_type } });
    }, [router]);

    const render = useCallback(({ item }: { item: Recommendation }) => (
        <PosterCard item={item} onPress={open} theme={theme} width={tileWidth} />
    ), [open, theme, tileWidth]);

    const updateTaste = () => router.push({ pathname: '/profile-setup', params: { initialStep: 'taste' } });
    const refresh = () => trigger.current(true);
    const loadMore = useCallback(async () => {
        if (!uid || loading || loadingMore || !visible.hasMore || visible.items.length >= MAX_SESSION_RECOMMENDATIONS) return;
        const token = generation.current;
        setLoadingMore(true);
        setMoreError('');
        try {
            const next = await loadMoreRecommendations(uid, latest.current, MAX_SESSION_RECOMMENDATIONS);
            if (generation.current === token && next) setView({ uid, ...next });
        } catch {
            if (generation.current === token) setMoreError('Could not load additional recommendations.');
        } finally {
            if (generation.current === token) setLoadingMore(false);
        }
    }, [uid, loading, loadingMore, visible.hasMore, visible.items.length]);
    const filtered = ordered.filter(item => filter === 'All' || item.media_type === (filter === 'Films' ? 'movie' : 'tv'));

    const lead = filtered[0];
    const duo = filtered.slice(1, 3);
    const gridItems = filtered.slice(lead ? (duo.length === 2 ? 3 : 1) : 0);
    const { colors } = theme;
    const isBestMatch = lead?.matchKind === 'strongest_plot_match' || lead?.matchKind === 'verified_title';
    const heroArtPath = lead?.backdrop_path || lead?.poster_path;
    const heroEyebrow = isBestMatch
        ? `BEST MATCH · ${lead?.media_type === 'tv' ? 'SERIES' : 'FILM'}`
        : lead?.matchKind === 'possible_plot_match'
            ? `POSSIBLE MATCH · ${lead?.media_type === 'tv' ? 'SERIES' : 'FILM'}`
            : `SPOTLIGHT · ${lead?.media_type === 'tv' ? 'SERIES' : 'FILM'}`;
    const duoTitle = isBestMatch
        ? 'Related Picks'
        : profile?.preferences?.mode === 'ai'
            ? 'Because of Your Taste'
            : 'Evening Double Feature';

    return (
        <Animated.FlatList
            key={columns}
            numColumns={columns}
            data={gridItems}
            renderItem={render}
            keyExtractor={itemKey}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onEndReached={() => void loadMore()}
            onEndReachedThreshold={0.45}
            initialNumToRender={columns * 3}
            windowSize={5}
            showsVerticalScrollIndicator={false}
            columnWrapperStyle={styles.row}
            contentContainerStyle={{ paddingBottom: clearance }}
            style={{ backgroundColor: colors.background }}
            refreshControl={<RefreshControl refreshing={loading && visible.items.length > 0} onRefresh={refresh} tintColor={colors.primary} />}
            ListHeaderComponent={
                <View>
                    {lead ? (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Open featured title ${lead.title}`}
                            onPress={() => open(lead)}
                            style={styles.heroBox}
                        >
                            <AmbientLightSpill seed={heroArtPath || lead.id} height={HERO_HEIGHT} />
                            <CinematicMatchCut cutKey={`${lead.media_type}:${lead.id}`} style={StyleSheet.absoluteFill}>
                                <Animated.View style={[StyleSheet.absoluteFill, heroParallaxStyle]}>
                                    <ImageWithFallback
                                        type="backdrop"
                                        source={{ uri: heroArtPath ? `https://image.tmdb.org/t/p/w780${heroArtPath}` : '' }}
                                        style={StyleSheet.absoluteFill}
                                    />
                                </Animated.View>
                            </CinematicMatchCut>
                            <LinearGradient
                                pointerEvents="none"
                                colors={['rgba(8,9,12,0.52)', 'rgba(8,9,12,0.06)', `${colors.background}E6`, colors.background]}
                                locations={[0, 0.36, 0.78, 1]}
                                style={StyleSheet.absoluteFill}
                            />
                            <View style={[styles.heroTopBar, { paddingTop: insets.top + 8 }]}>
                                <View style={styles.spineBadge}>
                                    <SpineMorphButton lightOverride />
                                </View>
                            </View>
                            <KineticTypography triggerKey={`${lead.media_type}:${lead.id}`} style={styles.heroCaption}>
                                <Text style={[styles.heroEyebrow, { color: 'rgba(245,246,248,0.78)' }]}>
                                    {heroEyebrow}
                                </Text>
                                <Text numberOfLines={2} style={[styles.heroTitle, { color: '#F5F6F8' }]}>
                                    {lead.title}
                                </Text>
                                {!!lead.reason && (
                                    <Text numberOfLines={2} style={[styles.heroReason, { color: 'rgba(245,246,248,0.82)' }]}>
                                        {lead.reason}
                                    </Text>
                                )}
                            </KineticTypography>
                        </Pressable>
                    ) : (
                        <View style={[styles.compactTopBar, { paddingTop: insets.top + 10 }]}>
                            <SpineMorphButton />
                        </View>
                    )}

                    <View style={styles.filterBar}>
                        <View style={[styles.filterRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Animated.View
                                pointerEvents="none"
                                style={[
                                    styles.filterPill,
                                    { backgroundColor: colors.primary },
                                    filterPillStyle,
                                ]}
                            />
                            {(['All', 'Films', 'Series'] as const).map(value => {
                                const selected = filter === value;
                                return (
                                    <Pressable
                                        key={value}
                                        onPress={() => setFilter(value)}
                                        accessibilityRole="button"
                                        accessibilityLabel={value}
                                        accessibilityState={{ selected }}
                                        style={styles.chip}
                                    >
                                        <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.secondary }]}>
                                            {value}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Refresh recommendations"
                            onPress={refresh}
                            disabled={loading}
                            style={styles.refreshBtn}
                        >
                            <Ionicons name="refresh-outline" size={19} color={colors.secondary} />
                        </Pressable>
                    </View>

                    {duo.length === 2 && (
                        <FilmGateReveal triggerKey={duo.map(itemKey).join(',')} style={styles.sectionBlock}>
                            <View style={styles.sectionHead}>
                                <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
                                    {duoTitle}
                                </Text>
                            </View>
                            <View style={styles.duoRow}>
                                {duo.map(item => {
                                    const duoArt = item.backdrop_path || item.poster_path;
                                    return (
                                        <ObsidianPressable
                                            key={itemKey(item)}
                                            onPress={() => open(item)}
                                            accessibilityLabel={item.title}
                                            containerStyle={styles.duoFlex}
                                            style={[
                                                styles.duoCard,
                                                {
                                                    backgroundColor: colors.card,
                                                    borderColor: colors.border,
                                                },
                                            ]}
                                        >
                                            <ImageWithFallback
                                                type="backdrop"
                                                source={{ uri: duoArt ? `https://image.tmdb.org/t/p/w500${duoArt}` : '' }}
                                                style={styles.duoImage}
                                            />
                                            <View style={[styles.duoRim, { backgroundColor: colors.rim }]} pointerEvents="none" />
                                            <View style={styles.duoBody}>
                                                <Text numberOfLines={1} style={[styles.duoTitle, { color: colors.text }]}>
                                                    {item.title}
                                                </Text>
                                                <Text numberOfLines={1} style={[styles.duoSub, { color: colors.secondary }]}>
                                                    {item.media_type === 'tv' ? 'Series' : 'Film'}
                                                </Text>
                                            </View>
                                        </ObsidianPressable>
                                    );
                                })}
                            </View>
                        </FilmGateReveal>
                    )}

                    {gridItems.length > 0 && (
                        <View style={[styles.sectionHead, { paddingHorizontal: obsidian.gutter, marginTop: 18, marginBottom: 10 }]}>
                            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
                                Continue Exploring
                            </Text>
                            <Text style={[styles.countLabel, { color: colors.secondary }]}>
                                {filtered.length} titles
                            </Text>
                        </View>
                    )}

                    {!!visible.notice && (
                        <View style={styles.noticeRow}>
                            <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: colors.secondary, flex: 1 }]}>
                                {visible.notice}
                            </Text>
                            {visible.degraded && (
                                <ObsidianPressable
                                    onPress={refresh}
                                    style={[styles.retryPill, { borderColor: colors.border, backgroundColor: colors.card }]}
                                >
                                    <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '600' }}>Retry Identification</Text>
                                </ObsidianPressable>
                            )}
                        </View>
                    )}
                </View>
            }
            ListFooterComponent={
                lead ? (
                    <View style={styles.footerWrap}>
                        {loadingMore && (
                            <View style={styles.footerStatus}>
                                <ActivityIndicator size="small" color={colors.primary} />
                                <Text style={[styles.footerNote, { color: colors.secondary }]}>Loading more picks…</Text>
                            </View>
                        )}
                        {!!moreError && (
                            <View style={[styles.footerStatus, { gap: 10 }]}>
                                <Text style={[styles.footerNote, { color: colors.secondary }]}>{moreError}</Text>
                                <ObsidianPressable
                                    onPress={() => void loadMore()}
                                    style={[styles.retryPill, { borderColor: colors.border, backgroundColor: colors.card }]}
                                >
                                    <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: '600' }}>Retry</Text>
                                </ObsidianPressable>
                            </View>
                        )}
                        {!loadingMore && !moreError && !visible.hasMore && visible.items.length > 0 && (
                            <View style={styles.endOfFeed}>
                                <Text style={[styles.footerNote, { color: colors.secondary }]}>
                                    Showing {filtered.length} personalized {filtered.length === 1 ? 'title' : 'titles'}
                                </Text>
                                <ObsidianPressable
                                    onPress={refresh}
                                    style={[styles.tuneFooter, { borderColor: colors.border, backgroundColor: colors.card }]}
                                >
                                    <Ionicons name="refresh-outline" size={16} color={colors.primary} />
                                    <Text style={[styles.tuneText, { color: colors.text }]}>Refresh recommendations</Text>
                                </ObsidianPressable>
                            </View>
                        )}
                        <ObsidianPressable
                            onPress={updateTaste}
                            style={[styles.tuneFooter, { borderColor: colors.border, backgroundColor: colors.card }]}
                        >
                            <Ionicons name="options-outline" size={16} color={colors.primary} />
                            <Text style={[styles.tuneText, { color: colors.text }]}>Tune recommendations</Text>
                        </ObsidianPressable>
                    </View>
                ) : undefined
            }
            ListEmptyComponent={
                !lead ? (
                    <View style={styles.empty}>
                        {loading || profileLoading ? (
                            <ActivityIndicator color={colors.primary} />
                        ) : (
                            <>
                                <Text style={[styles.emptyText, { color: colors.secondary }]}>
                                    {profile?.preferences
                                        ? 'No titles match this filter yet.'
                                        : 'Set your taste to start discovering films and series.'}
                                </Text>
                                <ObsidianPressable
                                    onPress={updateTaste}
                                    style={[styles.tuneFooter, { borderColor: colors.border, backgroundColor: colors.card, marginTop: 16 }]}
                                >
                                    <Text style={[styles.tuneText, { color: colors.primary }]}>Tune recommendations</Text>
                                </ObsidianPressable>
                            </>
                        )}
                    </View>
                ) : null
            }
        />
    );
}

const styles = StyleSheet.create({
    heroBox: {
        width: '100%',
        height: HERO_HEIGHT,
        overflow: 'hidden',
        justifyContent: 'space-between',
    },
    heroTopBar: {
        paddingHorizontal: obsidian.gutter,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        zIndex: 4,
    },
    spineBadge: {
        borderRadius: obsidian.radiusSm,
        borderCurve: 'continuous',
        backgroundColor: 'rgba(8, 9, 12, 0.56)',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    compactTopBar: {
        paddingHorizontal: obsidian.gutter,
        paddingBottom: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-start',
    },
    menuBtn: {
        width: 44,
        height: 44,
        borderRadius: 10,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroCaption: {
        paddingHorizontal: obsidian.gutter,
        paddingBottom: 16,
        gap: 4,
        zIndex: 4,
    },
    heroEyebrow: {
        fontSize: 10.5,
        fontWeight: '600',
        letterSpacing: 1.2,
    },
    heroTitle: {
        fontSize: 28,
        lineHeight: 32,
        fontWeight: '700',
        letterSpacing: -0.8,
    },
    heroReason: {
        fontSize: 13,
        lineHeight: 18,
    },
    filterBar: {
        paddingHorizontal: obsidian.gutter,
        paddingTop: 10,
        paddingBottom: 6,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    filterRow: {
        flexDirection: 'row',
        padding: 3,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        position: 'relative',
    },
    filterPill: {
        position: 'absolute',
        left: 3,
        top: 3,
        bottom: 3,
        width: 74,
        borderRadius: 6,
    },
    chip: {
        minHeight: 34,
        width: 74,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1,
    },
    chipText: {
        fontSize: 13,
        fontWeight: '600',
    },
    refreshBtn: {
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sectionBlock: {
        paddingHorizontal: obsidian.gutter,
        marginTop: 12,
    },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        marginBottom: 10,
    },
    sectionTitle: {
        fontSize: 19,
        lineHeight: 24,
        fontWeight: '600',
        letterSpacing: -0.4,
    },
    countLabel: {
        fontSize: 12,
        fontVariant: ['tabular-nums'],
    },
    duoRow: {
        flexDirection: 'row',
        gap: 12,
    },
    duoFlex: {
        flex: 1,
    },
    duoCard: {
        borderRadius: obsidian.radiusMd,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    duoImage: {
        width: '100%',
        aspectRatio: 16 / 10,
    },
    duoRim: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: StyleSheet.hairlineWidth,
        opacity: 0.7,
    },
    duoBody: {
        padding: 10,
        gap: 2,
    },
    duoTitle: {
        fontSize: 13.5,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    duoSub: {
        fontSize: 11.5,
    },
    row: {
        paddingHorizontal: obsidian.gutter,
        gap: 12,
    },
    tile: {
        marginBottom: 18,
    },
    posterWrap: {
        borderRadius: obsidian.radiusPoster,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    art: {
        width: '100%',
        aspectRatio: 2 / 3,
    },
    tileTitle: {
        fontSize: 13.5,
        lineHeight: 17,
        fontWeight: '600',
        marginTop: 7,
        letterSpacing: -0.15,
    },
    tileMeta: {
        fontSize: 11.5,
        marginTop: 2,
    },
    noticeRow: {
        paddingHorizontal: obsidian.gutter,
        marginTop: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    notice: {
        fontSize: 13,
        lineHeight: 18,
    },
    footerWrap: {
        gap: 10,
        marginTop: 4,
    },
    footerStatus: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 8,
    },
    footerNote: {
        fontSize: 12.5,
        textAlign: 'center',
    },
    endOfFeed: {
        gap: 8,
    },
    retryPill: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: obsidian.radiusSm,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
    },
    tuneFooter: {
        marginHorizontal: obsidian.gutter,
        marginTop: 6,
        minHeight: 44,
        borderRadius: obsidian.radiusMd,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    tuneText: {
        fontSize: 13.5,
        fontWeight: '600',
    },
    empty: {
        padding: 32,
        alignItems: 'center',
    },
    emptyText: {
        textAlign: 'center',
        fontSize: 14,
        lineHeight: 20,
    },
});
