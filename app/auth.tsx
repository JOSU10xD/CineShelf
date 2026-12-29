import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackdropGlow, OpticalLightSweep } from '../components/ObsidianEffects';
import { ObsidianPressable, obsidian } from '../components/ObsidianUI';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../hooks/useAuth';

export default function AuthScreen() {
    const { signInWithGoogle, signInAsGuest, loading } = useAuth();
    const { theme } = useTheme();
    const { colors } = theme;
    const insets = useSafeAreaInsets();
    const [pending, setPending] = React.useState(false);
    const busy = React.useRef(false);
    const [error, setError] = React.useState('');

    const signIn = async (action: () => Promise<void>) => {
        if (busy.current) return;
        busy.current = true;
        setPending(true);
        setError('');
        try {
            await action();
        } catch {
            setError('Sign-in failed. Please try again.');
        } finally {
            busy.current = false;
            setPending(false);
        }
    };

    const scrimWeb: ViewStyle | undefined = Platform.OS === 'web'
        ? ({ backgroundImage: `linear-gradient(180deg, transparent 20%, ${colors.background} 100%)` } as unknown as ViewStyle)
        : undefined;

    return (
        <ScrollView
            style={{ backgroundColor: colors.background }}
            contentContainerStyle={[styles.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }]}
        >
            <AmbientBackdropGlow height={260} />
            <View style={styles.content}>
                <View style={[styles.art, { borderColor: colors.border }]}>
                    <Image source={require('../assets/images/prism-coast.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
                    <View pointerEvents="none" style={[StyleSheet.absoluteFill, scrimWeb, Platform.OS !== 'web' && { backgroundColor: 'rgba(8,9,12,0.34)' }]} />
                    <OpticalLightSweep opacityScale={0.75} />
                    <View style={styles.lockupOverlay}>
                        <Image source={require('../assets/images/cineshelf-icon.png')} style={styles.appIcon} contentFit="cover" />
                        <Text style={styles.brandWordmark}>CineShelf</Text>
                    </View>
                </View>

                <Text style={[styles.eyebrow, { color: colors.secondary }]}>PERSONAL CINEMA COMPANION</Text>
                <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                    Curate what you want to watch.
                </Text>
                <Text style={[styles.subtitle, { color: colors.secondary }]}>
                    Keep films, series, stills, and an ordered personal Watchlist together—even offline.
                </Text>

                {!!error && (
                    <Text accessibilityLiveRegion="polite" style={{ color: colors.error, marginBottom: 12, fontSize: 13.5 }}>
                        {error}
                    </Text>
                )}

                <ObsidianPressable
                    onPress={() => void signIn(signInWithGoogle)}
                    disabled={loading || pending}
                    accessibilityLabel="Sign in with Google"
                    style={[styles.button, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                >
                    {loading || pending ? (
                        <ActivityIndicator color={colors.onPrimary} />
                    ) : (
                        <>
                            <Ionicons name="logo-google" size={18} color={colors.onPrimary} />
                            <Text style={[styles.buttonText, { color: colors.onPrimary }]}>Sign in with Google</Text>
                        </>
                    )}
                </ObsidianPressable>

                <ObsidianPressable
                    onPress={() => void signIn(signInAsGuest)}
                    disabled={loading || pending}
                    accessibilityLabel="Continue as guest"
                    style={[styles.button, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 10 }]}
                >
                    <Text style={[styles.buttonText, { color: colors.text }]}>Continue as guest</Text>
                </ObsidianPressable>
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: {
        flexGrow: 1,
        paddingHorizontal: obsidian.gutter,
        justifyContent: 'center',
    },
    content: {
        width: '100%',
        maxWidth: 440,
        alignSelf: 'center',
    },
    art: {
        aspectRatio: 16 / 10,
        marginBottom: 22,
        borderRadius: obsidian.radiusLg,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        justifyContent: 'flex-end',
    },
    lockupOverlay: {
        padding: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    appIcon: {
        width: 38,
        height: 38,
        borderRadius: 9,
    },
    brandWordmark: {
        color: '#F5F6F8',
        fontSize: 20,
        fontWeight: '600',
        letterSpacing: -0.5,
    },
    eyebrow: {
        fontSize: 10.5,
        fontWeight: '600',
        letterSpacing: 1.2,
        marginBottom: 6,
    },
    title: {
        fontSize: 30,
        lineHeight: 34,
        fontWeight: '700',
        letterSpacing: -0.8,
        marginBottom: 10,
    },
    subtitle: {
        fontSize: 15,
        lineHeight: 22,
        marginBottom: 24,
    },
    button: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        paddingHorizontal: 16,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        width: '100%',
        justifyContent: 'center',
        gap: 10,
    },
    buttonText: {
        fontSize: 15,
        fontWeight: '600',
        letterSpacing: -0.1,
    },
});
