import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DraggableFlatList, { RenderItemParams } from 'react-native-draggable-flatlist';
import { GlassSurface } from '../../../components/GlassSurface';
import { ImageWithFallback } from '../../../components/ImageWithFallback';
import { useApp } from '../../../contexts/AppContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { WatchlistItem } from '../../../hooks/useWatchlist';

const itemKey = (item: WatchlistItem) => item.key;

export default function WatchlistScreen() {
    const { watchlist, status, removeEntry, reorderWatchlist } = useApp();
    const { theme, reducedMotion } = useTheme();
    const router = useRouter();
    const [reordering, setReordering] = useState(false);
    const [dragItems, setDragItems] = useState<WatchlistItem[]>();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const busy = useRef(false);
    const removing = useRef(new Set<string>());

    const finish = useCallback(async (data: WatchlistItem[]) => {
        if (busy.current) return;
        busy.current = true;
        setError('');
        setDragItems(data);
        setSaving(true);
        try {
            await reorderWatchlist(data);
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
        void finish(next);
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
        router.push({ pathname: '/movie/[id]', params: { id: item.movieId, type: item.media_type || 'movie' } });
    }, [router]);
    const nativeDrag = Platform.OS !== 'web' && !reducedMotion;
    const row = useCallback((item: WatchlistItem, drag?: () => void, active?: boolean) => (
        <View style={[styles.row, {
            backgroundColor: theme.colors.card,
            borderColor: active ? theme.colors.primary : theme.colors.border,
        }]}>
            <Pressable onPress={() => open(item)} disabled={reordering} accessibilityRole="button" style={styles.main}>
                <ImageWithFallback
                    source={{ uri: item.posterPath ? `https://image.tmdb.org/t/p/w185${item.posterPath}` : '' }}
                    style={styles.poster}
                />
                <View style={styles.caption}>
                    <Text style={[styles.title, { color: theme.colors.text }]} numberOfLines={2}>{item.title}</Text>
                    <Text style={{ color: theme.colors.secondary }}>
                        {item.media_type === 'tv' ? 'Series' : item.media_type === 'movie' ? 'Film' : 'Saved title'}
                        {(item.first_air_date || item.release_date) ? ` · ${(item.first_air_date || item.release_date)?.slice(0, 4)}` : ''}
                    </Text>
                </View>
            </Pressable>
            {drag ? (
                <Pressable style={styles.action} onLongPress={drag} delayLongPress={160} disabled={saving}
                    accessibilityLabel={`Reorder ${item.title}`} accessibilityHint="Long press and drag, or use move actions"
                    accessibilityActions={[{ name: 'increment', label: 'Move down' }, { name: 'decrement', label: 'Move up' }]}
                    onAccessibilityAction={event => move(item.key, event.nativeEvent.actionName === 'increment' ? 1 : -1)}>
                    <Ionicons name="reorder-three-outline" color={theme.colors.primary} size={25} />
                </Pressable>
            ) : reordering ? (
                <View style={styles.arrowGroup}>
                    <Pressable style={styles.action} onPress={() => move(item.key, -1)} disabled={saving} accessibilityLabel={`Move ${item.title} up`}>
                        <Ionicons name="chevron-up" size={18} color={theme.colors.primary} />
                    </Pressable>
                    <Pressable style={styles.action} onPress={() => move(item.key, 1)} disabled={saving} accessibilityLabel={`Move ${item.title} down`}>
                        <Ionicons name="chevron-down" size={18} color={theme.colors.primary} />
                    </Pressable>
                </View>
            ) : (
                <Pressable style={styles.action} onPress={() => void remove(item.key)} accessibilityLabel={`Remove ${item.title}`} accessibilityRole="button">
                    <Ionicons name="bookmark" color={theme.colors.primary} size={21} />
                </Pressable>
            )}
        </View>
    ), [theme, open, move, remove, reordering, saving]);

    const renderDrag = useCallback(({ item, drag, isActive }: RenderItemParams<WatchlistItem>) => row(item, reordering ? drag : undefined, isActive), [row, reordering]);
    const renderNormal = useCallback(({ item }: { item: WatchlistItem }) => row(item), [row]);
    const header = (
        <GlassSurface style={styles.header}>
            <View style={styles.caption}>
                <Text style={[styles.heading, { color: theme.colors.text }]}>Your collection</Text>
                <Text style={{ color: theme.colors.secondary }} accessibilityLiveRegion="polite">
                    {error || (status === 'pending' ? 'Changes waiting to sync'
                        : status === 'error' ? 'Storage or sync unavailable'
                        : `${watchlist.length} ${watchlist.length === 1 ? 'title' : 'titles'}`)}
                </Text>
            </View>
            {watchlist.length > 1 && (
                <Pressable onPress={() => setReordering(current => !current)} accessibilityRole="button"
                    disabled={!!dragItems || saving} style={styles.action}>
                    <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>{reordering ? 'Done' : 'Reorder'}</Text>
                </Pressable>
            )}
        </GlassSurface>
    );

    return (
        <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
            {header}
            {nativeDrag ? (
                <DraggableFlatList data={dragItems ?? watchlist} renderItem={renderDrag} keyExtractor={itemKey}
                    onDragBegin={() => setDragItems(watchlist)}
                    onDragEnd={({ data, from, to }) => {
                        if (from === to) setDragItems(undefined);
                        else void finish(data);
                    }}
                    activationDistance={8} autoscrollThreshold={70} autoscrollSpeed={110}
                    contentContainerStyle={styles.list} windowSize={5} initialNumToRender={7}
                />
            ) : (
                <FlatList data={dragItems ?? watchlist} renderItem={renderNormal} keyExtractor={itemKey}
                    contentContainerStyle={styles.list} windowSize={5} initialNumToRender={7}
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            {status === 'loading' ? <ActivityIndicator color={theme.colors.primary} /> :
                                <Text style={{ color: theme.colors.secondary }}>
                                    {status === 'error' ? 'Couldn’t load saved titles.' : 'Save a film or series to start your collection.'}
                                </Text>}
                        </View>
                    }
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1 },
    header: { marginHorizontal: 16, marginTop: 16, marginBottom: 8, padding: 16, alignItems: 'center', flexDirection: 'row', gap: 12 },
    heading: { fontSize: 25, fontWeight: '800', letterSpacing: -0.6 },
    list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28 },
    row: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, marginBottom: 10, minHeight: 94 },
    main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8 },
    caption: { flex: 1, gap: 4 },
    title: { fontSize: 16, fontWeight: '700' },
    poster: { width: 50, height: 74, borderRadius: 9 },
    arrowGroup: { flexDirection: 'row' },
    action: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center' },
    empty: { padding: 24, alignItems: 'center' },
});
