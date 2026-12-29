import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import {
    Alert,
    BackHandler,
    Image,
    Pressable,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../contexts/AppContext';
import { useDrawer } from '../contexts/DrawerContext';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../hooks/useAuth';
import { useUserProfile } from '../hooks/useUserProfile';
import { GlassSurface } from './GlassSurface';
import { ObsidianBrandLockup, obsidian } from './ObsidianUI';

const AVATARS: Record<string, { uri: string }> = {
    '1': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-sunglasses_23-2149436188.jpg' },
    '2': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-pink-hair_23-2149436186.jpg' },
    '3': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-glasses_23-2149436190.jpg' },
    '4': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person_23-2149436192.jpg' },
};

export const Drawer = () => {
    const { isOpen, closeDrawer } = useDrawer();
    const { theme, reducedMotion } = useTheme();
    const { colors } = theme;
    const insets = useSafeAreaInsets();
    const width = Math.min(useWindowDimensions().width * 0.84, 320);
    const router = useRouter();
    const { user, signOut } = useAuth();
    const { profile } = useUserProfile(user?.uid);
    const { watchlist } = useApp();

    const translateX = useSharedValue(-width);
    const backdropOpacity = useSharedValue(0);
    const zIndex = useSharedValue(-1);
    const opened = useSharedValue(false);

    useEffect(() => {
        opened.value = isOpen;
        if (isOpen) {
            zIndex.value = 1000;
            translateX.value = withTiming(0, { duration: reducedMotion ? 0 : 220 });
            backdropOpacity.value = withTiming(0.62, { duration: reducedMotion ? 0 : 200 });
        } else {
            translateX.value = withTiming(-width, { duration: reducedMotion ? 0 : 200 }, finished => {
                if (finished) zIndex.value = -1;
            });
            backdropOpacity.value = withTiming(0, { duration: reducedMotion ? 0 : 180 });
        }
    }, [isOpen, width, reducedMotion, zIndex, translateX, backdropOpacity, opened]);

    useEffect(() => {
        if (!isOpen) return;
        const back = BackHandler.addEventListener('hardwareBackPress', () => { closeDrawer(); return true; });
        return () => back.remove();
    }, [isOpen, closeDrawer]);

    const drawerStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: translateX.value }],
        zIndex: zIndex.value,
    }));

    const backdropStyle = useAnimatedStyle(() => ({
        opacity: backdropOpacity.value,
        zIndex: zIndex.value === 1000 ? 999 : -1,
    }));

    const handleNavigation = (route: string) => {
        closeDrawer();
        router.push(route as any);
    };

    const handleSignOut = async () => {
        closeDrawer();
        try {
            await signOut();
            router.replace('/auth');
        } catch {
            Alert.alert('Could not sign out', 'Please try again.');
        }
    };

    const swipeClose = Gesture.Pan()
        .enabled(isOpen)
        .activeOffsetX(-14)
        .failOffsetY([-16, 16])
        .onUpdate(event => {
            translateX.value = Math.max(-width, Math.min(0, event.translationX));
            backdropOpacity.value = Math.max(0, 0.62 * (1 + translateX.value / width));
        })
        .onEnd(event => {
            if (event.translationX < -width * 0.28 || event.velocityX < -550) {
                runOnJS(closeDrawer)();
            } else {
                translateX.value = withTiming(0, { duration: reducedMotion ? 0 : 180 });
                backdropOpacity.value = withTiming(0.62, { duration: reducedMotion ? 0 : 180 });
            }
        })
        .onFinalize((_event, success) => {
            if (success || !opened.value) return;
            translateX.value = withTiming(0, { duration: reducedMotion ? 0 : 180 });
            backdropOpacity.value = withTiming(0.62, { duration: reducedMotion ? 0 : 180 });
        });

    const avatarSource = profile?.avatarId ? AVATARS[String(profile.avatarId)] : null;

    return (
        <>
            <Animated.View
                pointerEvents={isOpen ? 'auto' : 'none'}
                importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
                style={[styles.backdrop, backdropStyle]}
            >
                <Pressable style={StyleSheet.absoluteFill} onPress={closeDrawer} />
            </Animated.View>

            <GestureDetector gesture={swipeClose}>
                <Animated.View
                    pointerEvents={isOpen ? 'auto' : 'none'}
                    accessibilityViewIsModal={isOpen}
                    importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
                    style={[styles.drawer, drawerStyle, { width, borderRightColor: colors.border }]}
                >
                    <GlassSurface style={styles.surface}>
                        <View style={[styles.header, { borderBottomColor: colors.border, paddingTop: insets.top + 14 }]}>
                            <View style={styles.userInfo}>
                                {user ? (
                                    <>
                                        <View style={[styles.avatarContainer, { borderColor: colors.border }]}>
                                            {avatarSource ? (
                                                <Image source={avatarSource} style={styles.avatar} />
                                            ) : (
                                                <View style={[styles.avatarPlaceholder, { backgroundColor: colors.elevated }]}>
                                                    <Text style={[styles.avatarInitials, { color: colors.text }]}>
                                                        {profile?.username?.substring(0, 1).toUpperCase() || 'C'}
                                                    </Text>
                                                </View>
                                            )}
                                        </View>
                                        <View style={styles.userTextContainer}>
                                            <Text style={[styles.username, { color: colors.text }]} numberOfLines={1}>
                                                {profile?.username || 'Collector'}
                                            </Text>
                                            <TouchableOpacity onPress={() => handleNavigation('/profile-edit')}>
                                                <Text style={[styles.editProfileText, { color: colors.secondary }]}>Edit Profile</Text>
                                            </TouchableOpacity>
                                        </View>
                                    </>
                                ) : (
                                    <ObsidianBrandLockup />
                                )}
                            </View>
                            <Pressable onPress={closeDrawer} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close navigation">
                                <Ionicons name="close" size={20} color={colors.secondary} />
                            </Pressable>
                        </View>

                        <View style={styles.content}>
                            {user && (
                                <View style={[styles.statItem, { backgroundColor: colors.background, borderColor: colors.border }]}>
                                    <Text style={[styles.statNumber, { color: colors.primary }]}>{watchlist.length}</Text>
                                    <Text style={[styles.statLabel, { color: colors.secondary }]}>Titles in Watchlist</Text>
                                </View>
                            )}

                            <View style={styles.menuContainer}>
                                {[
                                    { label: 'Pick Genres', icon: 'grid-outline' as const, route: '/genre-picker' },
                                    { label: 'AI Assistant', icon: 'sparkles-outline' as const, route: '/ai-recommend' },
                                    { label: 'Settings', icon: 'settings-outline' as const, route: '/settings', a11y: 'Open settings' },
                                    { label: 'About', icon: 'information-circle-outline' as const, route: '/about' },
                                ].map(item => (
                                    <Pressable
                                        key={item.route}
                                        style={({ pressed }) => [
                                            styles.menuItem,
                                            { backgroundColor: pressed ? colors.selection : 'transparent' },
                                        ]}
                                        onPress={() => handleNavigation(item.route)}
                                        accessibilityRole="button"
                                        accessibilityLabel={item.a11y || item.label}
                                    >
                                        <Ionicons name={item.icon} size={20} color={colors.secondary} />
                                        <Text style={[styles.menuText, { color: colors.text }]}>{item.label}</Text>
                                    </Pressable>
                                ))}
                            </View>
                        </View>

                        <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: insets.bottom + 14 }]}>
                            {user ? (
                                <Pressable
                                    style={({ pressed }) => [
                                        styles.menuItem,
                                        { backgroundColor: pressed ? colors.error + '18' : 'transparent', width: '100%' },
                                    ]}
                                    onPress={handleSignOut}
                                >
                                    <Ionicons name="log-out-outline" size={20} color={colors.error} />
                                    <Text style={[styles.menuText, { color: colors.error }]}>Sign Out</Text>
                                </Pressable>
                            ) : (
                                <Pressable style={[styles.menuItem, { width: '100%' }]} onPress={() => handleNavigation('/auth')}>
                                    <Ionicons name="log-in-outline" size={20} color={colors.primary} />
                                    <Text style={[styles.menuText, { color: colors.primary }]}>Sign In</Text>
                                </Pressable>
                            )}
                            <Text style={[styles.versionText, { color: colors.secondary }]}>CineShelf · v2.0.0</Text>
                        </View>
                    </GlassSurface>
                </Animated.View>
            </GestureDetector>
        </>
    );
};

const styles = StyleSheet.create({
    backdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: '#000',
    },
    drawer: {
        position: 'absolute',
        top: 0,
        left: 0,
        bottom: 0,
        borderRightWidth: StyleSheet.hairlineWidth,
        shadowColor: '#000',
        shadowOffset: { width: 8, height: 0 },
        shadowOpacity: 0.45,
        shadowRadius: 20,
        elevation: 10,
    },
    surface: {
        flex: 1,
        borderRadius: 0,
        borderWidth: 0,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingBottom: 16,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    userInfo: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    userTextContainer: {
        flex: 1,
        justifyContent: 'center',
    },
    avatarContainer: {
        width: 44,
        height: 44,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    avatar: { width: '100%', height: '100%' },
    avatarPlaceholder: {
        width: '100%',
        height: '100%',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitials: { fontWeight: '700', fontSize: 18 },
    username: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
    editProfileText: { fontSize: 12, fontWeight: '500', marginTop: 2 },
    closeButton: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'flex-end',
        justifyContent: 'center',
    },
    content: {
        flex: 1,
        paddingVertical: 18,
    },
    statItem: {
        marginHorizontal: 18,
        marginBottom: 18,
        padding: 14,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 10,
    },
    statNumber: {
        fontSize: 22,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
    },
    statLabel: { fontSize: 13 },
    menuContainer: { gap: 2 },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 50,
        paddingHorizontal: 20,
        gap: 14,
    },
    menuText: { fontSize: 15, fontWeight: '500' },
    footer: {
        paddingTop: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
    },
    versionText: { fontSize: 11.5, marginTop: 6 },
});
