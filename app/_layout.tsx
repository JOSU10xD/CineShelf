import { DarkTheme, DefaultTheme, ThemeProvider as NavigationProvider } from '@react-navigation/native';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Drawer } from '../components/Drawer';
import { ChromaticTide } from '../components/ObsidianEffects';
import { ObsidianBrandLockup } from '../components/ObsidianUI';
import { PrismLaunch } from '../components/PrismLaunch';
import { AppProvider } from '../contexts/AppContext';
import { AuthProvider } from '../contexts/AuthContext';
import { DrawerProvider } from '../contexts/DrawerContext';
import { ProfileProvider } from '../contexts/ProfileContext';
import { ThemeProvider, useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../hooks/useAuth';
import { useUserProfile } from '../hooks/useUserProfile';
import { ensureBackgroundSync } from '../services/backgroundSync';

if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync().catch(() => {});

function RootLayoutNav() {
    const { user, signOut, loading: authLoading } = useAuth();
    const { profile, loading: profileLoading, preparingCloud } = useUserProfile(user?.uid);
    const segments = useSegments();
    const router = useRouter();
    const { theme, reducedMotion, themeTransition } = useTheme();

    useEffect(() => {
        if (user && !user.uid.startsWith('guest_')) void ensureBackgroundSync();
    }, [user]);

    useEffect(() => {
        if (authLoading || profileLoading || preparingCloud) return;

        const inAuthGroup = (segments[0] as string) === 'auth';
        const inProfileSetup = (segments[0] as string) === 'profile-setup';

        if (!user && !inAuthGroup) {
            router.replace('/auth' as any);
        } else if (user && (!profile || !profile.preferences) && !inProfileSetup) {
            router.replace('/profile-setup' as any);
        } else if (user && profile && profile.preferences && inAuthGroup) {
            router.replace('/(tabs)/discover' as any);
        }
    }, [user, profile, authLoading, profileLoading, preparingCloud, segments, router]);

    const baseTheme = theme.dark ? DarkTheme : DefaultTheme;
    const navTheme = {
        ...baseTheme,
        dark: theme.dark,
        colors: {
            ...baseTheme.colors,
            primary: theme.colors.primary,
            background: theme.colors.background,
            card: theme.colors.card,
            text: theme.colors.text,
            border: theme.colors.border,
            notification: theme.colors.notification,
        },
    };

    return (
        <NavigationProvider value={navTheme}>
            <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
                <Stack
                    screenOptions={{
                        headerShown: false,
                        animation: reducedMotion ? 'none' : 'slide_from_right',
                        animationDuration: 220,
                        gestureEnabled: true,
                        gestureDirection: 'horizontal',
                        contentStyle: { backgroundColor: theme.colors.background },
                    }}
                >
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="auth" options={{ headerShown: false, animation: reducedMotion ? 'none' : 'fade' }} />
                    <Stack.Screen name="profile-setup" options={{ headerShown: false }} />
                    <Stack.Screen name="movie/[id]" options={{ headerShown: false }} />
                    <Stack.Screen name="settings" options={{ presentation: 'card', headerShown: false }} />
                    <Stack.Screen name="about" options={{ presentation: 'modal', headerShown: false }} />
                </Stack>

                {(authLoading || profileLoading || preparingCloud) && (
                    <View style={[StyleSheet.absoluteFill, styles.waiting, { backgroundColor: theme.colors.background }]}>
                        <ObsidianBrandLockup />
                        {preparingCloud ? (
                            <>
                                <Text style={{ color: theme.colors.secondary }}>Connecting to your saved profile…</Text>
                                <Pressable onPress={() => void signOut().catch(() => {})} style={styles.signOut} accessibilityRole="button">
                                    <Text style={{ color: theme.colors.primary }}>Sign out</Text>
                                </Pressable>
                            </>
                        ) : (
                            <ActivityIndicator color={theme.colors.primary} />
                        )}
                    </View>
                )}

                <ChromaticTide transition={themeTransition} />
            </View>
        </NavigationProvider>
    );
}

export default function RootLayout() {
    const [mounted, setMounted] = useState(Platform.OS !== 'web');
    useEffect(() => { setMounted(true); }, []);
    if (!mounted) return <View style={styles.container} />;

    if (typeof window !== 'undefined' && !(window as any).ethereum) {
        try {
            (window as any).ethereum = { selectedAddress: null };
        } catch {
            // Ignore if we can't set it
        }
    }

    return (
        <GestureHandlerRootView style={styles.container}>
            <ThemeProvider>
                <AuthProvider>
                    <ProfileProvider>
                        <DrawerProvider>
                            <AppProvider>
                                <RootLayoutNav />
                                <Drawer />
                                <PrismLaunch />
                            </AppProvider>
                        </DrawerProvider>
                    </ProfileProvider>
                </AuthProvider>
            </ThemeProvider>
        </GestureHandlerRootView>
    );
}

const styles = StyleSheet.create({
    waiting: { alignItems: 'center', justifyContent: 'center', gap: 14 },
    signOut: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
    container: {
        flex: 1,
        backgroundColor: '#08090C',
    },
});
