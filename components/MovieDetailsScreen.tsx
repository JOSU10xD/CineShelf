import { Ionicons } from '@expo/vector-icons';
import { useSegments } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
    Extrapolation,
    FadeIn,
    interpolate,
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../contexts/AppContext';
import { useTheme } from '../contexts/ThemeContext';
import { isMediaId, isMediaType, mediaKey } from '../services/mediaIdentity';
import { detailsAreFresh, tmdbService, titleSummary } from '../services/tmdb';
import type { TMDBMovie, TMDBSearchResult } from '../types/tmdb';
import { GlassSurface } from './GlassSurface';
import { ImageWithFallback } from './ImageWithFallback';
import { AmbientBackdropGlow, OpticalLightSweep } from './ObsidianEffects';
import { ObsidianButton, ObsidianPressable, obsidian, useRailClearance } from './ObsidianUI';
import { TitleGallery } from './TitleGallery';

const cdn = 'https://image.tmdb.org/t/p/';
const HERO_HEIGHT = 272;

const messages = {
    invalid: 'This title link is invalid.',
    'not-found': 'This title is no longer available on TMDb.',
    proxy: 'The title service is missing its metadata route.',
    malformed: 'The title service returned an unexpected response.',
    authorization: 'The title service could not connect to TMDb.',
    'rate-limit': 'Too many requests. Try again shortly.',
    timeout: 'The title service took too long to reply.',
    network: 'The title service is offline or unreachable.',
    unavailable: 'The title service is temporarily unavailable.',
};

export function MovieDetailsScreen({ movieId, mediaType, onBack }: { movieId: string; mediaType: string; onBack: () => void }) {
    const { theme: { colors }, reducedMotion } = useTheme();
    const { watchlist, addToWatchlist, removeFromWatchlist } = useApp();
    const clearance = useRailClearance();
    const insets = useSafeAreaInsets();
    const segments = useSegments() as string[];
    const tab = segments[1];

    const [movie, setMovie] = useState<TMDBMovie>();
    const [loading, setLoading] = useState(true);
    const [failure, setFailure] = useState<keyof typeof messages>();
    const [retry, setRetry] = useState(0);
    const [notice, setNotice] = useState('');
    const [saving, setSaving] = useState(false);
    const [gallery, setGallery] = useState<number>();

    const scrollY = useSharedValue(0);
    const onScroll = useAnimatedScrollHandler(event => {
        scrollY.value = event.contentOffset.y;
    });
    const heroAnimatedStyle = useAnimatedStyle(() => {
        if (reducedMotion) return {};
        const translateY = interpolate(scrollY.value, [-100, 0, HERO_HEIGHT], [-24, 0, 72], Extrapolation.CLAMP);
        const scale = interpolate(scrollY.value, [-120, 0], [1.08, 1], Extrapolation.CLAMP);
        return { transform: [{ translateY }, { scale }] };
    });

    const headerBgStyle = useAnimatedStyle(() => ({
        opacity: interpolate(scrollY.value, [HERO_HEIGHT - 120, HERO_HEIGHT - 44], [0, 1], Extrapolation.CLAMP),
    }));

    const headerTitleStyle = useAnimatedStyle(() => ({
        opacity: interpolate(scrollY.value, [HERO_HEIGHT - 70, HERO_HEIGHT - 20], [0, 1], Extrapolation.CLAMP),
    }));

    const existing = isMediaType(mediaType) ? watchlist.find(item => item.key === mediaKey(mediaType, movieId)) : undefined;
    const summary = movie ?? titleSummary(mediaType, movieId) ?? (existing && isMediaType(mediaType) ? {
        id: Number(movieId),
        media_type: mediaType,
        title: existing.title,
        poster_path: existing.posterPath ?? null,
        first_air_date: existing.first_air_date,
        release_date: existing.release_date,
        vote_average: 0,
    } satisfies TMDBSearchResult : undefined);

    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;
        if (!isMediaType(mediaType) || !isMediaId(movieId)) {
            setFailure('invalid');
            setLoading(false);
            return;
        }
        setLoading(true);
        setFailure(undefined);
        void (async () => {
            const cached = await tmdbService.readMovieDetails(movieId, mediaType);
            if (signal.aborted) return;
            if (cached) setMovie(cached.title);
            if (!retry && cached && detailsAreFresh(cached.savedAt)) {
                setLoading(false);
                return;
            }
            const result = await tmdbService.getMovieDetails(movieId, mediaType, signal);
            if (signal.aborted) return;
            if ('title' in result) setMovie(result.title);
            else if (result.error !== 'cancelled') {
                if (result.error === 'not-found') setMovie(undefined);
                setFailure(result.error);
            }
            setLoading(false);
        })();
        return () => controller.abort();
    }, [movieId, mediaType, retry]);

    const save = async () => {
        if (!summary || !isMediaType(mediaType) || saving) return;
        setSaving(true);
        try {
            if (existing) await removeFromWatchlist(summary.id, mediaType);
            else await addToWatchlist(summary);
            setNotice(existing ? 'Removed from Watchlist' : 'Saved to Watchlist');
        } catch {
            setNotice('Could not save the Watchlist change.');
        } finally {
            setSaving(false);
        }
    };

    const title = summary?.title || summary?.name || '';
    const hero = movie?.backdrop_path || summary?.poster_path;
    const stills = [
        ...new Set([
            ...(movie?.images?.backdrops ?? []).map(image => image.file_path),
            ...(movie?.backdrop_path ? [movie.backdrop_path] : []),
        ]),
    ];
    const minutes = movie?.runtime || movie?.episode_run_time?.[0];
    const year = (summary?.release_date || summary?.first_air_date)?.slice(0, 4);
    const facts = [
        mediaType === 'tv' ? 'Series' : 'Film',
        year,
        minutes ? `${minutes} min` : undefined,
        movie?.vote_average ? `${movie.vote_average.toFixed(1)} / 10` : undefined,
    ].filter(Boolean).join(' · ');

    const backLabel = tab && tab !== 'title' ? tab : 'Back';

    const heroScrimWeb: ViewStyle | undefined = Platform.OS === 'web'
        ? ({
            backgroundImage: `linear-gradient(180deg, rgba(8,9,12,0.5) 0%, rgba(8,9,12,0.08) 40%, ${colors.background} 100%)`,
        } as unknown as ViewStyle)
        : undefined;

    return (
        <View style={{ flex: 1, backgroundColor: colors.background }}>
            <Animated.ScrollView
                onScroll={onScroll}
                scrollEventThrottle={16}
                contentContainerStyle={{ paddingBottom: clearance }}
                showsVerticalScrollIndicator={false}
            >
                {summary ? (
                    <View style={styles.heroWrap}>
                        <AmbientBackdropGlow height={HERO_HEIGHT} />
                        <Animated.View style={[StyleSheet.absoluteFill, heroAnimatedStyle]}>
                            <ImageWithFallback
                                type="backdrop"
                                source={{ uri: hero ? cdn + (movie?.backdrop_path ? 'w780' : 'w342') + hero : '' }}
                                style={StyleSheet.absoluteFill}
                            />
                        </Animated.View>
                        <OpticalLightSweep triggerKey={`${mediaType}:${movieId}`} opacityScale={0.6} />
                        {Platform.OS === 'web' ? (
                            <View pointerEvents="none" style={[StyleSheet.absoluteFill, heroScrimWeb]} />
                        ) : (
                            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                                <View style={{ flex: 0.8, backgroundColor: 'rgba(8,9,12,0.44)' }} />
                                <View style={{ flex: 1.2, backgroundColor: 'rgba(8,9,12,0.05)' }} />
                                <View style={{ flex: 1.0, backgroundColor: colors.background, opacity: 0.96 }} />
                            </View>
                        )}
                    </View>
                ) : (
                    <View style={{ height: insets.top + 56 }} />
                )}

                <View style={styles.body}>
                    {summary && (
                        <>
                            <Text style={[styles.eyebrow, { color: colors.secondary }]}>
                                {mediaType === 'tv' ? 'SERIES' : 'CINEMA'}
                            </Text>
                            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                                {title}
                            </Text>
                            {!!facts && <Text style={[styles.facts, { color: colors.secondary }]}>{facts}</Text>}

                            <View style={styles.actions}>
                                <ObsidianButton
                                    label={existing ? 'In Watchlist' : 'Add to Watchlist'}
                                    icon={existing ? 'checkmark-circle' : 'add'}
                                    primary
                                    selected={!!existing}
                                    disabled={saving}
                                    onPress={() => void save()}
                                    containerStyle={{ flex: 1 }}
                                />
                                {!!stills.length && (
                                    <ObsidianButton
                                        label={`Stills (${stills.length})`}
                                        icon="images-outline"
                                        onPress={() => setGallery(0)}
                                    />
                                )}
                            </View>
                        </>
                    )}

                    {loading && !movie && (
                        <ActivityIndicator accessibilityLabel="Loading title details" color={colors.primary} style={{ marginVertical: 16 }} />
                    )}

                    {!!failure && (
                        <Animated.View
                            entering={reducedMotion ? undefined : FadeIn.duration(180)}
                            style={[styles.notice, { backgroundColor: colors.card, borderColor: colors.border }]}
                        >
                            <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: 13.5, lineHeight: 19 }}>
                                {failure === 'not-found' || !movie ? messages[failure] : `Showing saved details. ${messages[failure]}`}
                            </Text>
                            {failure !== 'invalid' && failure !== 'not-found' && (
                                <ObsidianButton label="Retry" icon="refresh-outline" onPress={() => setRetry(retry + 1)} />
                            )}
                        </Animated.View>
                    )}

                    {!!notice && (
                        <Text accessibilityLiveRegion="polite" style={[styles.statusNote, { color: colors.secondary }]}>
                            {notice}
                        </Text>
                    )}

                    {!!movie?.overview && (
                        <Text style={[styles.overview, { color: colors.text }]}>{movie.overview}</Text>
                    )}

                    {!!stills.length && (
                        <View style={styles.section}>
                            <View style={styles.sectionHead}>
                                <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
                                    Stills
                                </Text>
                                <Text style={[styles.sectionMeta, { color: colors.secondary }]}>
                                    {stills.length} {stills.length === 1 ? 'frame' : 'frames'}
                                </Text>
                            </View>
                            <View style={styles.stillsGrid}>
                                {stills.slice(0, 3).map((path, index) => (
                                    <ObsidianPressable
                                        key={path}
                                        accessibilityLabel={`Open image ${index + 1}`}
                                        onPress={() => setGallery(index)}
                                        containerStyle={styles.stillCell}
                                    >
                                        <ImageWithFallback type="backdrop" source={{ uri: `${cdn}w780${path}` }} style={styles.still} />
                                    </ObsidianPressable>
                                ))}
                            </View>
                        </View>
                    )}

                    {!!movie?.credits?.cast?.length && (
                        <View style={styles.section}>
                            <View style={styles.sectionHead}>
                                <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
                                    Cast
                                </Text>
                            </View>
                            <View style={[styles.castList, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                {movie.credits.cast.slice(0, 8).map((person, idx) => (
                                    <Pressable
                                        key={person.id}
                                        accessibilityRole="link"
                                        onPress={() => void Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(person.name)}`)}
                                        style={({ pressed }) => [
                                            styles.castRow,
                                            idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                                            pressed && { opacity: 0.7 },
                                        ]}
                                    >
                                        <ImageWithFallback
                                            type="cast"
                                            source={{ uri: person.profile_path ? `${cdn}w185${person.profile_path}` : '' }}
                                            style={styles.castArt}
                                        />
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.castName, { color: colors.text }]}>{person.name}</Text>
                                            <Text style={[styles.castRole, { color: colors.secondary }]} numberOfLines={1}>
                                                {person.character || 'Cast'}
                                            </Text>
                                        </View>
                                        <Ionicons name="open-outline" size={16} color={colors.secondary} />
                                    </Pressable>
                                ))}
                            </View>
                        </View>
                    )}
                </View>
            </Animated.ScrollView>

            {/* Adaptive safe-area header prevents content from bleeding behind status bar or Back pill */}
            <View style={[styles.stickyHeader, { height: insets.top + 52 }]}>
                <Animated.View
                    pointerEvents="none"
                    style={[
                        StyleSheet.absoluteFill,
                        {
                            backgroundColor: colors.background,
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: colors.border,
                        },
                        headerBgStyle,
                    ]}
                />
                <View style={[styles.stickyHeaderRow, { paddingTop: insets.top + 6 }]}>
                    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
                        <GlassSurface style={styles.floatingBack}>
                            <Ionicons name="chevron-back" size={17} color={colors.text} />
                            <Text style={[styles.floatingBackText, { color: colors.text }]}>{backLabel}</Text>
                        </GlassSurface>
                    </Pressable>
                    <Animated.Text numberOfLines={1} style={[styles.stickyTitle, { color: colors.text }, headerTitleStyle]}>
                        {title}
                    </Animated.Text>
                    <View style={{ width: 64 }} />
                </View>
            </View>

            {gallery !== undefined && (
                <TitleGallery
                    images={stills.map(path => `${cdn}w1280${path}`)}
                    start={gallery}
                    title={title}
                    close={() => setGallery(undefined)}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    heroWrap: {
        width: '100%',
        height: HERO_HEIGHT,
        overflow: 'hidden',
    },
    stickyHeader: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 15,
    },
    stickyHeaderRow: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        gap: 10,
    },
    stickyTitle: {
        flex: 1,
        textAlign: 'center',
        fontSize: 15,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    floatingBack: {
        minHeight: 38,
        paddingHorizontal: 12,
        paddingLeft: 8,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    floatingBackText: {
        fontSize: 13.5,
        fontWeight: '600',
        textTransform: 'capitalize',
    },
    body: {
        paddingHorizontal: obsidian.gutter,
        gap: 10,
    },
    eyebrow: {
        fontSize: 10.5,
        fontWeight: '600',
        letterSpacing: 1.2,
    },
    title: {
        fontSize: 28,
        lineHeight: 32,
        fontWeight: '700',
        letterSpacing: -0.8,
    },
    facts: {
        fontSize: 13,
        fontVariant: ['tabular-nums'],
    },
    actions: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 6,
        marginBottom: 4,
    },
    notice: {
        padding: 14,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        gap: 10,
    },
    statusNote: {
        fontSize: 13,
    },
    overview: {
        fontSize: 14.5,
        lineHeight: 22,
        opacity: 0.9,
    },
    section: {
        marginTop: 14,
        gap: 10,
    },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '600',
        letterSpacing: -0.3,
    },
    sectionMeta: {
        fontSize: 12,
        fontVariant: ['tabular-nums'],
    },
    stillsGrid: {
        flexDirection: 'row',
        gap: 8,
    },
    stillCell: {
        flex: 1,
    },
    still: {
        width: '100%',
        aspectRatio: 16 / 9,
        borderRadius: obsidian.radiusSm,
    },
    castList: {
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    castRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 12,
        minHeight: 56,
    },
    castArt: {
        width: 40,
        height: 40,
        borderRadius: 6,
    },
    castName: {
        fontSize: 14,
        fontWeight: '600',
    },
    castRole: {
        fontSize: 12,
        marginTop: 1,
    },
});
