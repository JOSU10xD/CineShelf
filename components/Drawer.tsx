import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import {
    Alert,
    BackHandler,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    Easing,
    Extrapolation,
    interpolate,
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
import { ObsidianAvatar } from './ObsidianAvatars';
import { SpineMorphButton, obsidian } from './ObsidianUI';

const DRAWER_EASE = Easing.bezier(0.22, 1, 0.36, 1);

export const Drawer = () => {
    const { isOpen, closeDrawer, drawerProgress } = useDrawer();
    const { theme, reducedMotion, reducedTransparency, effectMode } = useTheme();
    const { colors } = theme;
    const insets = useSafeAreaInsets();
    const width = Math.min(useWindowDimensions().width * 0.82, 316);
    const router = useRouter();
    const pathname = usePathname();
    const { user, signOut } = useAuth();
    const { profile } = useUserProfile(user?.uid);
    const { watchlist } = useApp();

    const zIndex = useSharedValue(-1);
    const opened = useSharedValue(false);
    const onDiscover = pathname === '/discover' || pathname === '/(tabs)/discover' || pathname === '/';

    useEffect(() => {
        opened.value = isOpen;
        if (isOpen) {
            zIndex.value = 1000;
            drawerProgress.value = reducedMotion
                ? 1
                : withTiming(1, { duration: 330, easing: DRAWER_EASE });
        } else {
            drawerProgress.value = reducedMotion
                ? 0
                : withTiming(0, { duration: 300, easing: DRAWER_EASE }, finished => {
                    if (finished) zIndex.value = -1;
                });
            if (reducedMotion) zIndex.value = -1;
        }
    }, [isOpen, reducedMotion, zIndex, drawerProgress, opened]);

    useEffect(() => {
        if (!isOpen) return;
        const back = BackHandler.addEventListener('hardwareBackPress', () => {
            closeDrawer();
            return true;
        });
        return () => back.remove();
    }, [isOpen, closeDrawer]);

    const drawerStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: interpolate(drawerProgress.value, [0, 1], [-width, 0], Extrapolation.CLAMP) }],
        zIndex: zIndex.value,
    }));

    const backdropStyle = useAnimatedStyle(() => ({
        opacity: interpolate(drawerProgress.value, [0, 1], [0, 0.58], Extrapolation.CLAMP),
        zIndex: zIndex.value === 1000 ? 999 : -1,
    }));

    const profileAnimStyle = useAnimatedStyle(() => {
        if (reducedMotion) return {};
        return {
            opacity: interpolate(drawerProgress.value, [0.15, 0.72], [0, 1], Extrapolation.CLAMP),
            transform: [{ translateX: interpolate(drawerProgress.value, [0.15, 0.72], [-10, 0], Extrapolation.CLAMP) }],
        };
    });

    const primaryAnimStyle = useAnimatedStyle(() => {
        if (reducedMotion) return {};
        return {
            opacity: interpolate(drawerProgress.value, [0.24, 0.82], [0, 1], Extrapolation.CLAMP),
            transform: [{ translateX: interpolate(drawerProgress.value, [0.24, 0.82], [-12, 0], Extrapolation.CLAMP) }],
        };
    });

    const toolsAnimStyle = useAnimatedStyle(() => {
        if (reducedMotion) return {};
        return {
            opacity: interpolate(drawerProgress.value, [0.34, 0.94], [0, 1], Extrapolation.CLAMP),
            transform: [{ translateX: interpolate(drawerProgress.value, [0.34, 0.94], [-12, 0], Extrapolation.CLAMP) }],
        };
    });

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

    // Interactive swipe-left to dismiss synchronized with single drawerProgress
    const swipeClose = Gesture.Pan()
        .enabled(isOpen)
        .activeOffsetX(-14)
        .failOffsetY([-16, 16])
        .onUpdate(event => {
            const nextX = Math.max(-width, Math.min(0, event.translationX));
            drawerProgress.value = Math.max(0, Math.min(1, 1 + nextX / width));
        })
        .onEnd(event => {
            if (event.translationX < -width * 0.28 || event.velocityX < -550) {
                runOnJS(closeDrawer)();
            } else {
                drawerProgress.value = reducedMotion ? 1 : withTiming(1, { duration: 240, easing: DRAWER_EASE });
            }
        })
        .onFinalize((_event, success) => {
            if (success || !opened.value) return;
            drawerProgress.value = reducedMotion ? 1 : withTiming(1, { duration: 240, easing: DRAWER_EASE });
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

    const solid = reducedTransparency || effectMode === 'performance';
    const drawerBg = solid
        ? colors.card
        : theme.dark
            ? 'rgba(15, 17, 22, 0.94)'
            : 'rgba(244, 242, 237, 0.96)';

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
                    style={[
                        styles.drawer,
                        drawerStyle,
                        {
                            width,
                            borderRightColor: colors.border,
                            backgroundColor: drawerBg,
                        },
                        Platform.OS === 'web' && !solid ? ({ backdropFilter: 'blur(20px) saturate(140%)', WebkitBackdropFilter: 'blur(20px) saturate(140%)' } as any) : undefined,
                    ]}
                >
                    <View style={styles.surface}>
                        <View
                            style={[
                                styles.brandBar,
                                {
                                    paddingTop: insets.top + 8,
                                    paddingLeft: obsidian.gutter + 44 + 12,
                                    borderBottomColor: colors.border,
                                },
                            ]}
                        >
                            <Text style={[styles.brandWordmark, { color: colors.text }]}>CineShelf</Text>
                        </View>

                        <ScrollView
                            style={styles.scrollBody}
                            contentContainerStyle={styles.scrollContent}
                            showsVerticalScrollIndicator={false}
                        >
                            {user && (
                                <Animated.View style={[styles.profileBar, { borderBottomColor: colors.border }, profileAnimStyle]}>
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
                                </Animated.View>
                            )}

                            <View style={styles.content}>
                                <Animated.View style={[styles.menuGroup, primaryAnimStyle]}>
                                    {primaryLinks.map(renderLink)}
                                </Animated.View>
                                <View style={[styles.divider, { backgroundColor: colors.border }]} />
                                <Animated.View style={[styles.menuGroup, toolsAnimStyle]}>
                                    {toolLinks.map(renderLink)}
                                </Animated.View>
                            </View>
                        </ScrollView>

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
                    </View>
                </Animated.View>
            </GestureDetector>

            {(onDiscover || isOpen) && (
                <View
                    pointerEvents="box-none"
                    style={[
                        styles.persistentTrigger,
                        { top: insets.top + 8, left: obsidian.gutter },
                    ]}
                >
                    <SpineMorphButton lightOverride={onDiscover} />
                </View>
            )}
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
        alignItems: 'center',
        paddingRight: 18,
        paddingBottom: 12,
        minHeight: 56,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    brandWordmark: {
        fontSize: 18,
        fontWeight: '600',
        letterSpacing: -0.5,
        lineHeight: 44,
    },
    scrollBody: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
    },
    persistentTrigger: {
        position: 'absolute',
        zIndex: 1100,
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
