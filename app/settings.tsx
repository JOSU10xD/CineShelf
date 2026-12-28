import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { GlassSurface } from '../components/GlassSurface';
import { useApp } from '../contexts/AppContext';
import { useAuth } from '../hooks/useAuth';
import { readGuestWatchlist } from '../hooks/useWatchlist';
import { makeWatchlistBackup, readWatchlistBackup } from '../services/watchlistModel';
import { GlassMode, ThemeKey, themes, useTheme } from '../contexts/ThemeContext';

export default function Settings() {
    const { theme, setTheme, glassMode, reduceMotion, updateAppearance } = useTheme();
    const { user, guestUid } = useAuth();
    const { watchlist, importWatchlist, loading } = useApp();
    const [backup, setBackup] = useState<string>();
    const [message, setMessage] = useState('');
    const [mergeGuest, setMergeGuest] = useState(false);
    const busy = useRef(false);
    const act = async (task: () => Promise<void>, failure: string) => {
        if (busy.current) return;
        busy.current = true;
        setMessage('');
        try { await task(); } catch { setMessage(failure); } finally { busy.current = false; }
    };
    const glassOptions: [GlassMode, string][] = [
        ['adaptive', 'Adaptive Glass'], ['enhanced', 'Enhanced Glass'], ['performance', 'Performance Mode'],
    ];
    const router = useRouter();
    const insets = useSafeAreaInsets();

    const ThemeOption = ({ themeKey, label }: { themeKey: ThemeKey; label: string }) => {
        const t = themes[themeKey];
        const isActive = theme.key === themeKey;

        return (
            <Pressable
                style={[
                    styles.themeOption,
                    {
                        backgroundColor: t.colors.card,
                        borderColor: isActive ? theme.colors.primary : t.colors.border,
                        borderWidth: isActive ? 2 : 1,
                    },
                ]}
                onPress={() => void act(() => setTheme(themeKey), 'Could not save the selected theme')}
                accessibilityRole="button" accessibilityState={{ selected: isActive }}
            >
                <View style={styles.themePreview}>
                    <View style={[styles.colorSwatch, { backgroundColor: t.colors.background }]} />
                    <View style={[styles.colorSwatch, { backgroundColor: t.colors.primary }]} />
                    <View style={[styles.colorSwatch, { backgroundColor: t.colors.text }]} />
                </View>
                <Text style={[styles.themeLabel, { color: t.colors.text }]}>{label}</Text>
                {isActive && (
                    <View style={[styles.checkIcon, { backgroundColor: theme.colors.primary }]}>
                        <Ionicons name="checkmark" size={16} color="#FFF" />
                    </View>
                )}
            </Pressable>
        );
    };

    return (
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
            <View style={[styles.header, { borderBottomColor: theme.colors.border, backgroundColor: theme.colors.headerBackground, paddingTop: insets.top + 12 }]}>
                <Pressable onPress={() => router.back()} style={styles.backButton}>
                    <Ionicons name="arrow-back" size={24} color={theme.colors.headerText} />
                </Pressable>
                <Text style={[styles.headerTitle, { color: theme.colors.headerText }]}>Settings</Text>
                <View style={{ width: 24 }} />
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Appearance</Text>
                <Text style={[styles.sectionSubtitle, { color: theme.colors.secondary }]}>Choose your preferred theme</Text>

                <View style={styles.themeGrid}>
                    <ThemeOption themeKey="theme1" label="Bright & Dark" />
                    <ThemeOption themeKey="theme2" label="Cyan Dark" />
                    <ThemeOption themeKey="theme3" label="Muted Purple" />
                    <ThemeOption themeKey="theme4" label="Pink & Peach" />
                </View>
                <GlassSurface style={styles.section}>
                    {glassOptions.map(([mode, label]) => (
                        <Pressable key={mode} style={styles.action} accessibilityRole="radio" accessibilityState={{ checked: glassMode === mode }}
                            onPress={() => void act(() => updateAppearance({ glassMode: mode }), 'Could not save appearance')}>
                            <Text style={{ color: theme.colors.text }}>{label}</Text>
                            <Ionicons name={glassMode === mode ? 'radio-button-on' : 'radio-button-off'} size={21} color={theme.colors.primary} />
                        </Pressable>
                    ))}
                    <View style={styles.action}>
                        <Text style={{ color: theme.colors.text }}>Reduced Motion</Text>
                        <Switch accessibilityLabel="Reduced Motion" value={reduceMotion}
                            onValueChange={value => void act(() => updateAppearance({ reduceMotion: value }), 'Could not save appearance')} />
                    </View>
                </GlassSurface>
                {user && <GlassSurface style={styles.section}>
                    <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Watchlist backup</Text>
                    <Pressable accessibilityRole="button" style={styles.action} disabled={loading} onPress={() => {
                        const data = makeWatchlistBackup(watchlist);
                        setBackup(data);
                        void Share.share({ message: data }).catch(() => {});
                    }}>
                        <Text style={{ color: theme.colors.primary }}>Export watchlist</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" style={styles.action} onPress={() => setBackup('')}>
                        <Text style={{ color: theme.colors.primary }}>Restore from backup</Text>
                    </Pressable>
                    {backup !== undefined && <>
                        <TextInput value={backup} onChangeText={setBackup} multiline selectTextOnFocus autoCorrect={false}
                            accessibilityLabel="Watchlist backup text" placeholder="Paste CineShelf backup text"
                            placeholderTextColor={theme.colors.secondary} style={[styles.backupInput, { color: theme.colors.text, borderColor: theme.colors.border }]} />
                        <Pressable accessibilityRole="button" style={styles.action} disabled={!backup} onPress={() => {
                            void act(async () => {
                                const items = readWatchlistBackup(backup);
                                await importWatchlist(items);
                                setMessage('Backup merged into this watchlist');
                            }, 'Could not restore this backup');
                        }}>
                            <Text style={{ color: theme.colors.primary }}>Merge backup</Text>
                        </Pressable>
                    </>}
                    {guestUid && guestUid !== user.uid && (
                        <View>
                            {mergeGuest ? <>
                                <Text style={{ color: theme.colors.text }}>Add titles from the guest watchlist to this account?</Text>
                                <Pressable accessibilityRole="button" style={styles.action} onPress={() => void act(async () => {
                                    await importWatchlist(await readGuestWatchlist(guestUid));
                                    setMergeGuest(false);
                                    setMessage('Guest watchlist merged');
                                }, 'Could not merge the guest watchlist')}>
                                    <Text style={{ color: theme.colors.primary }}>Confirm merge</Text>
                                </Pressable>
                                <Pressable accessibilityRole="button" style={styles.action} onPress={() => setMergeGuest(false)}>
                                    <Text style={{ color: theme.colors.secondary }}>Cancel</Text>
                                </Pressable>
                            </> : <Pressable accessibilityRole="button" style={styles.action} onPress={() => setMergeGuest(true)}>
                                <Text style={{ color: theme.colors.primary }}>Merge guest watchlist</Text>
                            </Pressable>}
                        </View>
                    )}
                </GlassSurface>}
                {!!message && <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.text, marginTop: 10 }}>{message}</Text>}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    section: { padding: 14, marginTop: 16 },
    action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    backupInput: { borderWidth: 1, borderRadius: 12, padding: 10, minHeight: 75, maxHeight: 180 },
    container: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 20,
        paddingHorizontal: 20,
        borderBottomWidth: 1,
    },
    headerTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        fontFamily: 'System',
    },
    backButton: {
        padding: 4,
    },
    content: {
        padding: 20,
    },
    sectionTitle: {
        fontSize: 22,
        fontWeight: '700',
        marginBottom: 8,
        fontFamily: 'System',
    },
    sectionSubtitle: {
        fontSize: 16,
        marginBottom: 24,
        fontFamily: 'System',
    },
    themeGrid: {
        gap: 16,
    },
    themeOption: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
        borderRadius: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    themePreview: {
        flexDirection: 'row',
        marginRight: 16,
        gap: 8,
    },
    colorSwatch: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(0,0,0,0.1)',
    },
    themeLabel: {
        fontSize: 18,
        fontWeight: '600',
        flex: 1,
        fontFamily: 'System',
    },
    checkIcon: {
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
