import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DraggableFlatList, { RenderItemParams, ScaleDecorator } from 'react-native-draggable-flatlist';
import Animated, {
    FadeIn,
    FadeOut,
    LinearTransition,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ImageWithFallback } from '../../../components/ImageWithFallback';
import {
    ObsidianButton,
    ObsidianHeader,
    obsidian,
    useRailClearance,
} from '../../../components/ObsidianUI';
import { useApp } from '../../../contexts/AppContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { WatchlistItem } from '../../../hooks/useWatchlist';

const itemKey = (item: WatchlistItem) => item.key;

const feedback = (kind: 'selection' | 'commit') => {
    if (Platform.OS === 'web') return;
    void (kind === 'selection'
        ? Haptics.selectionAsync()
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    ).catch(() => {});
};

export default function WatchlistScreen() {
    const { watchlist, status, removeEntry, reorderWatchlist } = useApp();
    const { theme, reducedMotion } = useTheme();
    const { colors } = theme;
    const insets = useSafeAreaInsets();
    const router = useRouter();

    const [filter, setFilter] = useState<'Manual' | 'Films' | 'Series'>('Manual');
    const filterIndex = filter === 'Manual' ? 0 : filter === 'Films' ? 1 : 2;
    const filterPillX = useSharedValue(0);
    useEffect(() => {
        const target = filterIndex * 78;
        filterPillX.value = reducedMotion ? target : withSpring(target, obsidian.springSnappy);
    }, [filterIndex, reducedMotion, filterPillX]);
    const filterPillStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: filterPillX.value }],
    }));
    const [undo, setUndo] = useState<WatchlistItem[]>();
    const [openMoves, setOpenMoves] = useState<string>();
    const reordering = filter === 'Manual';
    const clearance = useRailClearance();
    const [dragItems, setDragItems] = useState<WatchlistItem[]>();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const busy = useRef(false);
    const removing = useRef(new Set<string>());
    const lastHaptic = useRef(0);
    const throttledSelectionHaptic = useCallback(() => {
        const now = Date.now();
        if (now - lastHaptic.current < 90) return;
        lastHaptic.current = now;
        feedback('selection');
    }, []);

    const finish = useCallback(async (data: WatchlistItem[], previous?: WatchlistItem[]) => {
        if (busy.current) return;
        busy.current = true;
        setError('');
        setOpenMoves(undefined);
        setDragItems(data);
        setSaving(true);
        try {
            await reorderWatchlist(data);
            setUndo(previous);
            feedback('commit');
        } catch {
            setError('Could not save the new order.');
        } finally {
            busy.current = false;
            setDragItems(undefined);
            setSaving(false);
        }
    }, [reorderWatchlist]);

    const move = useCallback((key: string, offset: number) => {
        const from = watchlist.findIndex(item => item.key === key);
        const to = from + offset;
        if (from < 0 || to < 0 || to >= watchlist.length) return;
        const next = [...watchlist];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        void finish(next, watchlist);
    }, [finish, watchlist]);

    const remove = useCallback(async (key: string) => {
        if (removing.current.has(key)) return;
        removing.current.add(key);
        setError('');
        try {
            await removeEntry(key);
        } catch {
            setError('Could not remove this title.');
        } finally {
            removing.current.delete(key);
        }
    }, [removeEntry]);

    const open = useCallback((item: WatchlistItem) => {
        router.push({ pathname: '/watchlist/title/[id]', params: { id: item.movieId, type: item.media_type || 'movie' } });
    }, [router]);

    const nativeDrag = Platform.OS !== 'web' && reordering;
    const shown = (dragItems ?? watchlist).filter(item =>
        reordering || item.media_type === (filter === 'Films' ? 'movie' : 'tv'),
    );

    const row = useCallback((item: WatchlistItem, index: number, drag?: () => void, active?: boolean) => {
        const year = (item.first_air_date || item.release_date)?.slice(0, 4);
        const mediaLabel = item.media_type === 'tv' ? 'Series' : item.media_type === 'movie' ? 'Film' : 'Saved title';
        return (
            <View
                style={[
                    styles.record,
                    {
                        backgroundColor: active ? colors.elevated : colors.card,
                        borderColor: active ? colors.primary : colors.border,
                        borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
                    },
                    active && styles.recordActive,
                ]}
            >
                {!active && <View pointerEvents="none" style={[styles.topRim, { backgroundColor: colors.rim }]} />}
                <View style={styles.row}>
                    <Text accessibilityLabel={`Position ${index + 1}`} style={[styles.index, { color: colors.secondary }]}>
                        {String(index + 1).padStart(2, '0')}
                    </Text>
                    <Pressable
                        onPress={() => open(item)}
                        disabled={!!active}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.main, pressed && { opacity: 0.72 }]}
                    >
                        <ImageWithFallback
                            source={{ uri: item.posterPath ? `https://image.tmdb.org/t/p/w185${item.posterPath}` : '' }}
                            style={styles.poster}
                        />
                        <View style={styles.caption}>
                            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                                {item.title}
                            </Text>
                            <Text style={[styles.meta, { color: colors.secondary }]}>
                                {[mediaLabel, year].filter(Boolean).join(' · ')}
                            </Text>
                        </View>
                    </Pressable>
                    {reordering && (
                        <Pressable
                            style={styles.action}
                            onLongPress={drag}
                            delayLongPress={130}
                            disabled={saving}
                            accessibilityRole="button"
                            onPress={() => setOpenMoves(current => current === item.key ? undefined : item.key)}
                            accessibilityLabel={`Reorder ${item.title}`}
                            accessibilityState={{ expanded: openMoves === item.key }}
                            accessibilityHint={drag ? 'Long press and drag, or tap for move controls' : 'Open move controls'}
                            accessibilityActions={[{ name: 'increment', label: 'Move down' }, { name: 'decrement', label: 'Move up' }]}
                            onAccessibilityAction={event => move(item.key, event.nativeEvent.actionName === 'increment' ? 1 : -1)}
                        >
                            <View style={styles.gripGrid}>
                                {[0, 1, 2, 3, 4, 5].map(dot => (
                                    <View
                                        key={dot}
                                        style={[styles.gripDot, { backgroundColor: active ? colors.primary : colors.secondary }]}
                                    />
                                ))}
                            </View>
                        </Pressable>
                    )}
                    <Pressable
                        style={styles.action}
                        disabled={saving || !!active}
                        onPress={() => void remove(item.key)}
                        accessibilityLabel={`Remove ${item.title}`}
                        accessibilityRole="button"
                    >
                        <Ionicons name="bookmark" color={colors.primary} size={17} />
                    </Pressable>
                </View>
                {reordering && openMoves === item.key && (
                    <View style={[styles.arrowGroup, { borderTopColor: colors.border }]}>
                        <ObsidianButton
                            label="Move up"
                            icon="chevron-up-outline"
                            disabled={saving || index === 0}
                            onPress={() => move(item.key, -1)}
                            style={styles.moveBtn}
                        />
                        <ObsidianButton
                            label="Move down"
                            icon="chevron-down-outline"
                            disabled={saving || index === watchlist.length - 1}
                            onPress={() => move(item.key, 1)}
                            style={styles.moveBtn}
                        />
                    </View>
                )}
            </View>
        );
    }, [colors, open, move, remove, reordering, saving, openMoves, watchlist.length]);

    const renderDrag = useCallback(
        ({ item, drag, isActive, getIndex }: RenderItemParams<WatchlistItem>) => (
            <ScaleDecorator activeScale={reducedMotion ? 1 : 1.025}>
                {row(item, getIndex() ?? 0, drag, isActive)}
            </ScaleDecorator>
        ),
        [row, reducedMotion],
    );

    const renderNormal = useCallback(
        ({ item, index }: { item: WatchlistItem; index: number }) => (
            <Animated.View layout={reducedMotion ? undefined : LinearTransition.springify().damping(22).stiffness(280)}>
                {row(item, index)}
            </Animated.View>
        ),
        [row, reducedMotion],
    );

    const statusLine = error
        || (status === 'pending'
            ? 'Changes waiting to sync'
            : status === 'error'
                ? 'Storage or sync unavailable'
                : `${shown.length} ${shown.length === 1 ? 'title' : 'titles'}`);

    const empty = (
        <View style={styles.empty}>
            {status === 'loading' ? (
                <ActivityIndicator color={colors.primary} />
            ) : (
                <Text style={{ color: colors.secondary, textAlign: 'center', fontSize: 14 }}>
                    {status === 'error'
                        ? 'Could not load saved titles.'
                        : watchlist.length
                            ? 'No saved titles match this filter.'
                            : 'Save a film or series to start building your Watchlist.'}
                </Text>
            )}
        </View>
    );

    const header = (
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
            <ObsidianHeader
                title="Watchlist"
                right={
                    <Text style={[styles.statusText, { color: colors.secondary }]} accessibilityLiveRegion="polite">
                        {statusLine}
                    </Text>
                }
            />
            <View style={[styles.filters, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Animated.View
                    pointerEvents="none"
                    style={[
                        styles.filterPill,
                        { backgroundColor: colors.primary },
                        filterPillStyle,
                    ]}
                />
                {(['Manual', 'Films', 'Series'] as const).map(value => {
                    const selected = filter === value;
                    return (
                        <Pressable
                            key={value}
                            disabled={saving || !!dragItems}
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
            {!!undo && (
                <Animated.View
                    entering={reducedMotion ? undefined : FadeIn.duration(160)}
                    exiting={reducedMotion ? undefined : FadeOut.duration(120)}
                    style={[styles.undoBar, { backgroundColor: colors.elevated, borderColor: colors.border }]}
                >
                    <Text style={{ color: colors.secondary, fontSize: 13 }}>Order updated</Text>
                    <Pressable
                        onPress={() => void finish(undo)}
                        disabled={saving || !!dragItems}
                        accessibilityRole="button"
                        style={styles.undoAction}
                    >
                        <Ionicons name="arrow-undo-outline" size={15} color={colors.primary} />
                        <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>Undo</Text>
                    </Pressable>
                </Animated.View>
            )}
        </View>
    );

    return (
        <View style={[styles.screen, { backgroundColor: colors.background }]}>
            {header}
            {nativeDrag ? (
                <DraggableFlatList
                    data={dragItems ?? watchlist}
                    renderItem={renderDrag}
                    keyExtractor={itemKey}
                    style={styles.listContainer}
                    containerStyle={styles.listContainer}
                    onDragBegin={() => {
                        setOpenMoves(undefined);
                        feedback('selection');
                        setDragItems(watchlist);
                    }}
                    onPlaceholderIndexChange={throttledSelectionHaptic}
                    onRelease={() => {
                        lastHaptic.current = 0;
                    }}
                    onDragEnd={({ data, from, to }) => {
                        if (from === to) setDragItems(undefined);
                        else void finish(data, dragItems ?? watchlist);
                    }}
                    autoscrollThreshold={76}
                    autoscrollSpeed={180}
                    animationConfig={
                        reducedMotion
                            ? { stiffness: 1000, damping: 65, overshootClamping: true }
                            : { damping: 22, stiffness: 280, mass: 0.9 }
                    }
                    contentContainerStyle={[styles.list, { paddingBottom: clearance }]}
                    windowSize={5}
                    initialNumToRender={10}
                    ListEmptyComponent={empty}
                />
            ) : (
                <FlatList
                    data={shown}
                    renderItem={renderNormal}
                    keyExtractor={itemKey}
                    style={styles.listContainer}
                    contentContainerStyle={[styles.list, { paddingBottom: clearance }]}
                    windowSize={5}
                    initialNumToRender={10}
                    ListEmptyComponent={empty}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1 },
    listContainer: { flex: 1 },
    header: {
        paddingHorizontal: obsidian.gutter,
        marginBottom: 8,
    },
    statusText: {
        fontSize: 12,
        fontVariant: ['tabular-nums'],
        paddingBottom: 6,
    },
    filters: {
        flexDirection: 'row',
        alignSelf: 'flex-start',
        padding: 3,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        marginBottom: 10,
        position: 'relative',
    },
    filterPill: {
        position: 'absolute',
        left: 3,
        top: 3,
        bottom: 3,
        width: 78,
        borderRadius: 6,
    },
    chip: {
        minHeight: 34,
        width: 78,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1,
    },
    chipText: {
        fontSize: 13,
        fontWeight: '600',
    },
    undoBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        minHeight: 40,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        marginBottom: 8,
    },
    undoAction: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 36,
        paddingHorizontal: 6,
    },
    list: { paddingHorizontal: obsidian.gutter },
    record: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: obsidian.radiusMd,
        marginBottom: 8,
        overflow: 'hidden',
    },
    recordActive: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.48,
        shadowRadius: 20,
        elevation: 10,
    },
    topRim: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: StyleSheet.hairlineWidth,
        opacity: 0.55,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 78,
        paddingLeft: 10,
        paddingRight: 4,
    },
    index: {
        width: 24,
        fontSize: 11.5,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
    main: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 9,
    },
    poster: {
        width: 42,
        height: 63,
        borderRadius: 5,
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
    action: {
        minWidth: 44,
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
    },
    gripGrid: {
        width: 14,
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 4,
        justifyContent: 'center',
        alignItems: 'center',
    },
    gripDot: {
        width: 3,
        height: 3,
        borderRadius: 1.5,
    },
    arrowGroup: {
        flexDirection: 'row',
        gap: 8,
        justifyContent: 'flex-end',
        padding: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    moveBtn: {
        minHeight: 38,
        paddingHorizontal: 12,
    },
    empty: {
        padding: 32,
        alignItems: 'center',
    },
});
