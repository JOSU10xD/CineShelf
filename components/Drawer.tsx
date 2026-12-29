import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import {
    Alert,
    BackHandler,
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
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../contexts/AppContext';
import { useDrawer } from '../contexts/DrawerContext';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../hooks/useAuth';
import { useUserProfile } from '../hooks/useUserProfile';
import { GlassSurface } from './GlassSurface';
import { ObsidianAvatar } from './ObsidianAvatars';
import { ObsidianBrandLockup } from './ObsidianUI';

export const Drawer = () => {
    const { isOpen, closeDrawer, drawerProgress } = useDrawer();
    const { theme, reducedMotion } = useTheme();
    const { colors } = theme;
    const insets = useSafeAreaInsets();
    const width = Math.min(useWindowDimensions().width * 0.82, 316);
    const router = useRouter();
    const pathname = usePathname();
    const { user, signOut } = useAuth();
    const { profile } = useUserProfile(user?.uid);
    const { watchlist } = useApp();

    // Left-aligned drawer slides in from -width -> 0
    const translateX = useSharedValue(-width);
    const backdropOpacity = useSharedValue(0);
    const zIndex = useSharedValue(-1);
    const opened = useSharedValue(false);

    useEffect(() => {
        opened.value = isOpen;
        if (isOpen) {
            zIndex.value = 1000;
            translateX.value = reducedMotion ? 0 : withSpring(0, { damping: 24, stiffness: 300, mass: 0.85 });
            drawerProgress.value = reducedMotion ? 1 : withSpring(1, { damping: 24, stiffness: 300, mass: 0.85 });
            backdropOpacity.value = withTiming(0.62, { duration: reducedMotion ? 0 : 240 });
        } else {
            translateX.value = withTiming(-width, { duration: reducedMotion ? 0 : 230 }, finished => {
                if (finished) zIndex.value = -1;
            });
            drawerProgress.value = withTiming(0, { duration: reducedMotion ? 0 : 230 });
            backdropOpacity.value = withTiming(0, { duration: reducedMotion ? 0 : 210 });
        }
    }, [isOpen, width, reducedMotion, zIndex, translateX, backdropOpacity, opened, drawerProgress]);

    useEffect(() => {
        if (!isOpen) return;
        const back = BackHandler.addEventListener('hardwareBackPress', () => {
            closeDrawer();
            return true;
        });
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

    // Interactive swipe-left to dismiss
    const swipeClose = Gesture.Pan()
        .enabled(isOpen)
        .activeOffsetX(-14)
        .failOffsetY([-16, 16])
        .onUpdate(event => {
            const nextX = Math.max(-width, Math.min(0, event.translationX));
            translateX.value = nextX;
            const progress = Math.max(0, Math.min(1, 1 + nextX / width));
            drawerProgress.value = progress;
            backdropOpacity.value = 0.62 * progress;
        })
        .onEnd(event => {
            if (event.translationX < -width * 0.28 || event.velocityX < -550) {
                runOnJS(closeDrawer)();
            } else {
                translateX.value = reducedMotion ? 0 : withSpring(0, { damping: 24, stiffness: 300, mass: 0.85 });
                drawerProgress.value = reducedMotion ? 1 : withSpring(1, { damping: 24, stiffness: 300, mass: 0.85 });
                backdropOpacity.value = withTiming(0.62, { duration: reducedMotion ? 0 : 180 });
            }
        })
        .onFinalize((_event, success) => {
            if (success || !opened.value) return;
            translateX.value = reducedMotion ? 0 : withSpring(0, { damping: 24, stiffness: 300, mass: 0.85 });
            drawerProgress.value = reducedMotion ? 1 : withSpring(1, { damping: 24, stiffness: 300, mass: 0.85 });
            backdropOpacity.value = withTiming(0.62, { duration: reducedMotion ? 0 : 180 });
        });

    const primaryLinks = [
        { label: 'Discover', icon: 'compass-outline' as const, route: '/(tabs)/discover', match: '/discover' },
        { label: 'Search', icon: 'search-outline' as const, route: '/(tabs)/search', match: '/search' },
        { label: 'Watchlist', icon: 'bookmark-outline' as const, route: '/(tabs)/watchlist/watchlist', match: '/watchlist' },
    ];

    const toolLinks = [
        { label: 'Appearance', icon: 'options-outline' as const, route: '/you/appearance', match: '/appearance' },
        { label: 'Pick Genres', icon: 'grid-outline' as const, route: '/genre-picker', match: '/genre-picker' },
        { label: 'AI Assistant', icon: 'sparkles-outline' as const, route: '/ai-recommend', match: '/ai-recommend' },
        { label: 'Settings', icon: 'settings-outline' as const, route: '/settings', match: '/settings', a11y: 'Open settings' },
        { label: 'About', icon: 'information-circle-outline' as const, route: '/about', match: '/about' },
    ];

    const renderLink = (item: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; route: string; match: string; a11y?: string }) => {
        const active = pathname?.includes(item.match);
        return (
            <Pressable
                key={item.route}
                style={({ pressed }) => [
                    styles.menuItem,
                    active && { backgroundColor: colors.selection },
                    pressed && { opacity: 0.78 },
                ]}
                onPress={() => handleNavigation(item.route)}
                accessibilityRole="button"
                accessibilityLabel={item.a11y || item.label}
                accessibilityState={{ selected: !!active }}
            >
                <View style={[styles.activeBar, { backgroundColor: active ? colors.primary : 'transparent' }]} />
                <Ionicons name={item.icon} size={19} color={active ? colors.primary : colors.secondary} />
                <Text style={[styles.menuText, { color: active ? colors.primary : colors.text, fontWeight: active ? '600' : '500' }]}>
                    {item.label}
                </Text>
            </Pressable>
        );
    };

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
                        <View style={[styles.brandBar, { paddingTop: insets.top + 12, borderBottomColor: colors.border }]}>
                            <ObsidianBrandLockup />
                            <Pressable
                                onPress={closeDrawer}
                                style={styles.closeButton}
                                accessibilityRole="button"
                                accessibilityLabel="Close navigation"
                            >
                                <Ionicons name="close" size={20} color={colors.secondary} />
                            </Pressable>
                        </View>

                        {user && (
                            <View style={[styles.profileBar, { borderBottomColor: colors.border }]}>
                                <ObsidianAvatar id={profile?.avatarId} size={42} />
                                <View style={styles.userTextContainer}>
                                    <Text style={[styles.username, { color: colors.text }]} numberOfLines={1}>
                                        {profile?.username || 'Collector'}
                                    </Text>
                                    <View style={styles.profileMetaRow}>
                                        <Text style={[styles.countText, { color: colors.secondary }]}>
                                            {watchlist.length} {watchlist.length === 1 ? 'title' : 'titles'}
                                        </Text>
                                        <Text style={{ color: colors.secondary, fontSize: 12 }}>·</Text>
                                        <TouchableOpacity onPress={() => handleNavigation('/profile-edit')}>
                                            <Text style={[styles.editProfileText, { color: colors.primary }]}>Edit Profile</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            </View>
                        )}

                        <View style={styles.content}>
                            <View style={styles.menuGroup}>
                                {primaryLinks.map(renderLink)}
                            </View>
                            <View style={[styles.divider, { backgroundColor: colors.border }]} />
                            <View style={styles.menuGroup}>
                                {toolLinks.map(renderLink)}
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
                                    <View style={styles.activeBar} />
                                    <Ionicons name="log-out-outline" size={19} color={colors.error} />
                                    <Text style={[styles.menuText, { color: colors.error }]}>Sign Out</Text>
                                </Pressable>
                            ) : (
                                <Pressable style={[styles.menuItem, { width: '100%' }]} onPress={() => handleNavigation('/auth')}>
                                    <View style={styles.activeBar} />
                                    <Ionicons name="log-in-outline" size={19} color={colors.primary} />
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
    brandBar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingBottom: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    profileBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 18,
        paddingVertical: 14,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    userTextContainer: {
        flex: 1,
        justifyContent: 'center',
    },
    username: {
        fontSize: 16,
        fontWeight: '700',
        letterSpacing: -0.3,
    },
    profileMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 2,
    },
    countText: {
        fontSize: 12,
        fontVariant: ['tabular-nums'],
    },
    editProfileText: {
        fontSize: 12,
        fontWeight: '600',
    },
    closeButton: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'flex-end',
        justifyContent: 'center',
    },
    content: {
        flex: 1,
        paddingVertical: 10,
    },
    menuGroup: {
        gap: 2,
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginHorizontal: 18,
        marginVertical: 10,
    },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 46,
        paddingRight: 18,
        gap: 12,
    },
    activeBar: {
        width: 3,
        height: 20,
        borderTopRightRadius: 2,
        borderBottomRightRadius: 2,
        marginRight: 4,
    },
    menuText: {
        fontSize: 14.5,
    },
    footer: {
        paddingTop: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
    },
    versionText: {
        fontSize: 11.5,
        marginTop: 4,
    },
});
