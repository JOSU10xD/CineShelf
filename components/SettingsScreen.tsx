import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { GestureResponderEvent, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../contexts/AppContext';
import { EffectMode, ThemeKey, themes, useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../hooks/useAuth';
import { readGuestWatchlist } from '../hooks/useWatchlist';
import { makeWatchlistBackup, readWatchlistBackup } from '../services/watchlistModel';
import { AmbientBackdropGlow, OpticalLightSweep } from './ObsidianEffects';
import { ObsidianButton, ObsidianHeader, ObsidianPressable, obsidian, useRailClearance } from './ObsidianUI';

const themeMeta: { key: ThemeKey; label: string; subtitle: string }[] = [
    { key: 'theme2', label: 'Obsidian', subtitle: 'True obsidian & smoked graphite' },
    { key: 'theme1', label: 'Noir Slate', subtitle: 'Warm charcoal & champagne ivory' },
    { key: 'theme3', label: 'High Contrast', subtitle: 'Maximum ink & border contrast' },
    { key: 'theme4', label: 'Archival Stone', subtitle: 'Refined warm daylight paper' },
];

export function SettingsScreen({ inTab = false }: { inTab?: boolean }) {
    const { theme, setTheme, effectMode, reduceMotion, replayIntro, updateAppearance } = useTheme();
    const { colors } = theme;
    const { user, guestUid } = useAuth();
    const { watchlist, importWatchlist, loading } = useApp();
    const [backup, setBackup] = useState<string>();
    const [message, setMessage] = useState('');
    const [mergeGuest, setMergeGuest] = useState(false);
    const busy = useRef(false);
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const clearance = useRailClearance();

    const act = async (task: () => Promise<void>, failure: string) => {
        if (busy.current) return;
        busy.current = true;
        setMessage('');
        try { await task(); } catch { setMessage(failure); } finally { busy.current = false; }
    };

    const qualityOptions: [EffectMode, string, string][] = [
        ['enhanced', 'Enhanced', 'All optical reflections, ambient glow & moving specular sweeps'],
        ['balanced', 'Balanced (Default)', 'Selective Liquid Glass, scroll parallax & gesture highlights'],
        ['performance', 'Performance', 'Minimal decorative rendering & lightweight solid surfaces'],
    ];

    const currentMeta = themeMeta.find(t => t.key === theme.key) ?? themeMeta[0];

    const selectTheme = (key: ThemeKey, e?: GestureResponderEvent) => {
        const origin = e?.nativeEvent
            ? { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }
            : undefined;
        void act(() => setTheme(key, origin), 'Could not save the selected theme');
    };

    return (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
            <View style={[styles.header, { borderBottomColor: colors.border, paddingTop: insets.top + 8 }]}>
                <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.backButton}>
                    <Ionicons name="chevron-back" size={22} color={colors.text} />
                </Pressable>
                <Text style={[styles.headerTitle, { color: colors.text }]}>Appearance</Text>
                <View style={{ width: 44 }} />
            </View>

            <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[styles.content, { paddingBottom: inTab ? clearance : insets.bottom + 28 }]}
                showsVerticalScrollIndicator={false}
            >
                <ObsidianHeader title="Appearance" subtitle="CineShelf settings" />

                <View style={[styles.preview, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <AmbientBackdropGlow height={140} />
                    <OpticalLightSweep triggerKey={theme.key} opacityScale={0.7} />
                    <View pointerEvents="none" style={[styles.topRim, { backgroundColor: colors.rim }]} />
                    <View style={styles.previewBrandRow}>
                        <Image source={require('../assets/images/cineshelf-icon.png')} style={styles.previewIcon} contentFit="cover" />
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.previewName, { color: colors.text }]}>{currentMeta.label}</Text>
                            <Text style={{ color: colors.secondary, fontSize: 12.5 }}>{currentMeta.subtitle}</Text>
                        </View>
                        <ObsidianButton label="Replay Intro" icon="play-outline" onPress={replayIntro} style={styles.replayBtn} />
                    </View>
                    <View style={[styles.palette, { borderColor: colors.border }]} accessibilityLabel="Current palette">
                        {[colors.background, colors.card, colors.elevated, colors.secondary, colors.primary].map((color, index) => (
                            <View key={index} style={{ flex: 1, backgroundColor: color }} />
                        ))}
                    </View>
                </View>

                <Text style={[styles.sectionTitle, { color: colors.text }]}>Display palette</Text>
                <View style={styles.themeGrid}>
                    {themeMeta.map(({ key, label, subtitle }) => {
                        const t = themes[key];
                        const isActive = theme.key === key;
                        return (
                            <Pressable
                                key={key}
                                onPress={e => selectTheme(key, e)}
                                accessibilityRole="button"
                                accessibilityLabel={label}
                                accessibilityState={{ selected: isActive }}
                                style={({ pressed }) => [
                                    styles.themeOption,
                                    {
                                        backgroundColor: t.colors.card,
                                        borderColor: isActive ? colors.primary : t.colors.border,
                                        borderWidth: isActive ? 1.5 : StyleSheet.hairlineWidth,
                                        opacity: pressed ? 0.85 : 1,
                                    },
                                ]}
                            >
                                <View style={styles.themePreview}>
                                    <View style={[styles.colorSwatch, { backgroundColor: t.colors.background, borderColor: t.colors.border }]} />
                                    <View style={[styles.colorSwatch, { backgroundColor: t.colors.primary, borderColor: t.colors.border }]} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.themeLabel, { color: t.colors.text }]}>{label}</Text>
                                    <Text style={{ color: t.colors.secondary, fontSize: 12 }}>{subtitle}</Text>
                                </View>
                                {isActive && (
                                    <View style={[styles.checkIcon, { backgroundColor: colors.primary }]}>
                                        <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
                                    </View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>

                <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 22 }]}>Visual effect quality</Text>
                <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    {qualityOptions.map(([mode, label, desc], idx) => (
                        <ObsidianPressable
                            key={mode}
                            style={[
                                styles.action,
                                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={label}
                            accessibilityState={{ selected: effectMode === mode }}
                            onPress={() => void act(() => updateAppearance({ glassMode: mode }), 'Could not save appearance')}
                        >
                            <View style={{ flex: 1, paddingRight: 10 }}>
                                <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '600' }}>{label}</Text>
                                <Text style={{ color: colors.secondary, fontSize: 12, marginTop: 1 }}>{desc}</Text>
                            </View>
                            <Ionicons
                                name={effectMode === mode ? 'radio-button-on' : 'radio-button-off'}
                                size={20}
                                color={effectMode === mode ? colors.primary : colors.secondary}
                            />
                        </ObsidianPressable>
                    ))}
                    <View style={[styles.action, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                        <View style={{ flex: 1, paddingRight: 10 }}>
                            <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '600' }}>Reduced Motion</Text>
                            <Text style={{ color: colors.secondary, fontSize: 12, marginTop: 1 }}>Minimize spatial transitions & spring travel</Text>
                        </View>
                        <Switch
                            accessibilityLabel="Reduced Motion"
                            value={reduceMotion}
                            onValueChange={value => void act(() => updateAppearance({ reduceMotion: value }), 'Could not save appearance')}
                        />
                    </View>
                </View>

                {user && (
                    <>
                        <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 22 }]}>Watchlist backup</Text>
                        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Pressable
                                accessibilityRole="button"
                                style={styles.action}
                                disabled={loading}
                                onPress={() => {
                                    const data = makeWatchlistBackup(watchlist);
                                    setBackup(data);
                                    void Share.share({ message: data }).catch(() => {});
                                }}
                            >
                                <Text style={{ color: colors.primary, fontSize: 14.5, fontWeight: '600' }}>Export watchlist</Text>
                                <Ionicons name="share-outline" size={18} color={colors.primary} />
                            </Pressable>
                            <Pressable
                                accessibilityRole="button"
                                style={[styles.action, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
                                onPress={() => setBackup('')}
                            >
                                <Text style={{ color: colors.primary, fontSize: 14.5, fontWeight: '600' }}>Restore from backup</Text>
                                <Ionicons name="download-outline" size={18} color={colors.primary} />
                            </Pressable>
                            {backup !== undefined && (
                                <View style={{ paddingTop: 10, gap: 8 }}>
                                    <TextInput
                                        value={backup}
                                        onChangeText={setBackup}
                                        multiline
                                        selectTextOnFocus
                                        autoCorrect={false}
                                        accessibilityLabel="Watchlist backup text"
                                        placeholder="Paste CineShelf backup text"
                                        placeholderTextColor={colors.secondary}
                                        style={[styles.backupInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                                    />
                                    <Pressable
                                        accessibilityRole="button"
                                        style={styles.action}
                                        disabled={!backup}
                                        onPress={() => {
                                            void act(async () => {
                                                const items = readWatchlistBackup(backup);
                                                await importWatchlist(items);
                                                setMessage('Backup merged into this watchlist');
                                            }, 'Could not restore this backup');
                                        }}
                                    >
                                        <Text style={{ color: colors.primary, fontWeight: '600' }}>Merge backup</Text>
                                    </Pressable>
                                </View>
                            )}
                            {guestUid && guestUid !== user.uid && (
                                <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 8 }}>
                                    {mergeGuest ? (
                                        <>
                                            <Text style={{ color: colors.text, fontSize: 13.5, marginBottom: 4 }}>
                                                Add titles from the guest watchlist to this account?
                                            </Text>
                                            <Pressable
                                                accessibilityRole="button"
                                                style={styles.action}
                                                onPress={() =>
                                                    void act(async () => {
                                                        await importWatchlist(await readGuestWatchlist(guestUid));
                                                        setMergeGuest(false);
                                                        setMessage('Guest watchlist merged');
                                                    }, 'Could not merge the guest watchlist')
                                                }
                                            >
                                                <Text style={{ color: colors.primary, fontWeight: '600' }}>Confirm merge</Text>
                                            </Pressable>
                                            <Pressable accessibilityRole="button" style={styles.action} onPress={() => setMergeGuest(false)}>
                                                <Text style={{ color: colors.secondary }}>Cancel</Text>
                                            </Pressable>
                                        </>
                                    ) : (
                                        <Pressable accessibilityRole="button" style={styles.action} onPress={() => setMergeGuest(true)}>
                                            <Text style={{ color: colors.primary, fontSize: 14.5, fontWeight: '600' }}>Merge guest watchlist</Text>
                                        </Pressable>
                                    )}
                                </View>
                            )}
                        </View>
                    </>
                )}
                {!!message && (
                    <Text accessibilityLiveRegion="polite" style={{ color: colors.text, marginTop: 12, fontSize: 13.5 }}>
                        {message}
                    </Text>
                )}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 10,
        paddingHorizontal: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    headerTitle: {
        fontSize: 16,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    backButton: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    content: { padding: obsidian.gutter },
    preview: {
        borderRadius: obsidian.radiusLg,
        borderWidth: StyleSheet.hairlineWidth,
        padding: 16,
        gap: 14,
        marginBottom: 22,
        overflow: 'hidden',
    },
    topRim: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: StyleSheet.hairlineWidth,
        opacity: 0.65,
    },
    previewBrandRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    previewIcon: {
        width: 44,
        height: 44,
        borderRadius: 10,
    },
    previewName: {
        fontSize: 18,
        fontWeight: '700',
        letterSpacing: -0.3,
    },
    replayBtn: {
        minHeight: 36,
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    palette: {
        height: 28,
        flexDirection: 'row',
        overflow: 'hidden',
        borderRadius: obsidian.radiusSm,
        borderWidth: StyleSheet.hairlineWidth,
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: '600',
        letterSpacing: -0.2,
        marginBottom: 10,
    },
    themeGrid: { gap: 8 },
    themeOption: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        borderRadius: obsidian.radiusMd,
        gap: 12,
    },
    themePreview: {
        flexDirection: 'row',
        gap: 6,
    },
    colorSwatch: {
        width: 22,
        height: 22,
        borderRadius: 5,
        borderWidth: StyleSheet.hairlineWidth,
    },
    themeLabel: {
        fontSize: 15,
        fontWeight: '600',
    },
    checkIcon: {
        width: 22,
        height: 22,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    section: {
        paddingHorizontal: 14,
        paddingVertical: 4,
        borderRadius: obsidian.radiusLg,
        borderWidth: StyleSheet.hairlineWidth,
    },
    action: {
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 10,
        gap: 8,
    },
    backupInput: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: obsidian.radiusSm,
        padding: 10,
        minHeight: 75,
        maxHeight: 180,
        fontSize: 13,
    },
});
