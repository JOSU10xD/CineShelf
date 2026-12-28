import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GlassSurface } from '../../../components/GlassSurface';
import { ImageWithFallback } from '../../../components/ImageWithFallback';
import { useApp } from '../../../contexts/AppContext';
import { useProfile } from '../../../contexts/ProfileContext';
import { Theme, useTheme } from '../../../contexts/ThemeContext';
import { useAuth } from '../../../hooks/useAuth';
import { onAppActive } from '../../../services/lifecycle';
import { mediaKey } from '../../../services/mediaIdentity';
import { loadRecommendations, readRecommendations, Recommendation, recommendationFingerprint } from '../../../services/recommendations';

const empty: Recommendation[] = [];
const itemKey = (item: Recommendation) => mediaKey(item.media_type, item.id);

const PosterCard = memo(function PosterCard({ item, onPress, theme, width }: {
    item: Recommendation; onPress: (item: Recommendation) => void; theme: Theme; width: number;
}) {
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={item.title}
            onPress={() => onPress(item)}
            style={({ pressed }) => [styles.tile, { width }, pressed && styles.pressed]}>
            <ImageWithFallback
                source={{ uri: item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : '' }}
                style={styles.art}
            />
            <Text style={[styles.title, { color: theme.colors.text }]} numberOfLines={2}>{item.title}</Text>
            <Text style={{ color: theme.colors.secondary }} numberOfLines={2}>
                {item.reason || (item.media_type === 'tv' ? 'Series' : 'Film')}
            </Text>
        </Pressable>
    );
});

export default function DiscoverScreen() {
    const router = useRouter();
    const { user } = useAuth();
    const { watchlist } = useApp();
    const { profile, loading: profileLoading } = useProfile();
    const { theme } = useTheme();
    const { width } = useWindowDimensions();
    const columns = width >= 920 ? 5 : width >= 640 ? 4 : width >= 420 ? 3 : 2;
    const tileWidth = Math.floor((width - 32 - (columns - 1) * 12) / columns);
    const uid = user?.uid;
    const latest = useRef(profile?.preferences);
    useEffect(() => { latest.current = profile?.preferences; }, [profile?.preferences]);
    const fingerprint = recommendationFingerprint(profile?.preferences);
    const [view, setView] = useState<{ uid?: string; items: Recommendation[]; notice?: string }>({ items: empty });
    const [loading, setLoading] = useState(false);
    const generation = useRef(0);
    const trigger = useRef<(refresh: boolean) => void>(() => {});
    const visible = view.uid === uid ? view : { items: empty };

    const ordered = useMemo(() => {
        if (!watchlist.length) return visible.items;
        const saved = new Set(watchlist.map(item => item.key));
        const earlier: Recommendation[] = [];
        const later: Recommendation[] = [];
        for (const item of visible.items) {
            (saved.has(itemKey(item)) && item.reason !== 'Title verified on TMDb' ? later : earlier).push(item);
        }
        return [...earlier, ...later];
    }, [visible.items, watchlist]);

    useFocusEffect(useCallback(() => {
        if (!uid || profileLoading || fingerprint !== recommendationFingerprint(latest.current)) return;
        const start = async (refresh: boolean) => {
            const token = ++generation.current;
            const current = () => generation.current === token;
            setLoading(true);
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
                if (current()) setView(previous => ({
                    uid, items: previous.uid === uid ? previous.items : empty,
                    notice: 'Recommendations are temporarily unavailable. Try again in a moment.',
                }));
            } finally {
                if (current()) setLoading(false);
            }
        };
        trigger.current = refresh => { void start(refresh); };
        if (AppState.currentState !== 'background') void start(false);
        const removeLifecycle = onAppActive(() => { void start(false); });
        return () => {
            generation.current += 1;
            trigger.current = () => {};
            removeLifecycle();
        };
    }, [uid, fingerprint, profileLoading]));

    const open = useCallback((item: Recommendation) => {
        router.push({ pathname: '/movie/[id]', params: { id: String(item.id), type: item.media_type } });
    }, [router]);
    const render = useCallback(({ item }: { item: Recommendation }) => (
        <PosterCard item={item} onPress={open} theme={theme} width={tileWidth} />
    ), [open, theme, tileWidth]);
    const updateTaste = () => router.push({ pathname: '/profile-setup', params: { initialStep: 'taste' } });
    const refresh = () => trigger.current(true);

    return (
        <FlatList
            key={columns}
            numColumns={columns}
            data={ordered}
            renderItem={render}
            keyExtractor={itemKey}
            initialNumToRender={columns * 3}
            windowSize={5}
            columnWrapperStyle={styles.row}
            contentContainerStyle={styles.content}
            style={{ backgroundColor: theme.colors.background }}
            refreshControl={<RefreshControl refreshing={loading && visible.items.length > 0} onRefresh={refresh} tintColor={theme.colors.primary} />}
            ListHeaderComponent={
                <GlassSurface style={styles.header}>
                    <View style={styles.headerText}>
                        <Text style={[styles.heading, { color: theme.colors.text }]}>Your next watch</Text>
                        <Pressable onPress={updateTaste} accessibilityRole="button" hitSlop={8}>
                            <Text style={{ color: theme.colors.primary }}>Tune your recommendations</Text>
                        </Pressable>
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel="Refresh recommendations"
                        onPress={refresh} disabled={loading} style={styles.icon}>
                        <Ionicons name="refresh" size={22} color={theme.colors.primary} />
                    </Pressable>
                    {visible.notice && <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: theme.colors.text }]}>{visible.notice}</Text>}
                </GlassSurface>
            }
            ListEmptyComponent={
                <View style={styles.empty}>
                    {loading || profileLoading ? <ActivityIndicator color={theme.colors.primary} /> :
                        <Text style={{ color: theme.colors.secondary }}>
                            {profile?.preferences ? 'No titles to show.' : 'Set your taste to start discovering films and series.'}
                        </Text>}
                </View>
            }
        />
    );
}

const styles = StyleSheet.create({
    content: { padding: 16, paddingBottom: 28 },
    row: { gap: 12 },
    header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', rowGap: 12, padding: 18, marginBottom: 20 },
    headerText: { flexGrow: 1, flexBasis: 170, gap: 6 },
    heading: { fontSize: 29, fontWeight: '800', letterSpacing: -1 },
    icon: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
    notice: { width: '100%', lineHeight: 20 },
    tile: { marginBottom: 20 },
    pressed: { opacity: 0.76 },
    art: { width: '100%', aspectRatio: 2 / 3, borderRadius: 15 },
    title: { fontSize: 15, fontWeight: '700', marginTop: 8, marginBottom: 3 },
    empty: { padding: 24, alignItems: 'center' },
});
