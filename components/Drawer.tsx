import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import {
    Alert,
    BackHandler,
    useWindowDimensions,
    Image,
    Pressable,
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withTiming
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from './GlassSurface';
import { useDrawer } from '../contexts/DrawerContext';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../hooks/useAuth';
import { useUserProfile } from '../hooks/useUserProfile';
import { useApp } from '../contexts/AppContext';

// Avatar assets mapping
const AVATARS: Record<string, any> = {
    '1': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-sunglasses_23-2149436188.jpg' },
    '2': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-pink-hair_23-2149436186.jpg' },
    '3': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-glasses_23-2149436190.jpg' },
    '4': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person_23-2149436192.jpg' },
};

export const Drawer = () => {
    const { isOpen, closeDrawer } = useDrawer();
    const { theme, reducedMotion } = useTheme();
    const insets = useSafeAreaInsets();
    const width = Math.min(useWindowDimensions().width * 0.86, 326);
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
            backdropOpacity.value = withTiming(0.52, { duration: reducedMotion ? 0 : 200 });
        } else {
            translateX.value = withTiming(-width, { duration: reducedMotion ? 0 : 220 }, (finished) => {
                if (finished) {
                    zIndex.value = -1;
                }
            });
            backdropOpacity.value = withTiming(0, { duration: reducedMotion ? 0 : 200 });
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
            backdropOpacity.value = Math.max(0, 0.52 * (1 + translateX.value / width));
        })
        .onEnd(event => {
            if (event.translationX < -width * 0.28 || event.velocityX < -550) {
                runOnJS(closeDrawer)();
            } else {
                translateX.value = withTiming(0, { duration: reducedMotion ? 0 : 180 });
                backdropOpacity.value = withTiming(0.52, { duration: reducedMotion ? 0 : 180 });
            }
        })
        .onFinalize((_event, success) => {
            if (success || !opened.value) return;
            translateX.value = withTiming(0, { duration: reducedMotion ? 0 : 180 });
            backdropOpacity.value = withTiming(0.52, { duration: reducedMotion ? 0 : 180 });
        });

    const avatarSource = profile?.avatarId ? AVATARS[String(profile.avatarId)] : null;


    return (
        <>
            <Animated.View pointerEvents={isOpen ? 'auto' : 'none'} importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'} style={[styles.backdrop, backdropStyle]}>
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
                    { width, borderRightColor: theme.colors.border },
                ]}
            >
                <GlassSurface style={styles.surface}>
                <View style={[styles.header, { borderBottomColor: theme.colors.border, paddingTop: insets.top + 14 }]}>
                    <View style={styles.userInfo}>
                        {user ? (
                            <>
                                <View style={styles.avatarContainer}>
                                    {avatarSource ? (
                                        <Image source={avatarSource} style={styles.avatar} />
                                    ) : (
                                        <View style={[styles.avatarPlaceholder, { backgroundColor: theme.colors.primary }]}>
                                            <Text style={styles.avatarInitials}>
                                                {profile?.username?.substring(0, 1).toUpperCase() || 'U'}
                                            </Text>
                                        </View>
                                    )}
                                </View>
                                <View style={styles.userTextContainer}>
                                    <Text style={[styles.username, { color: theme.colors.text }]} numberOfLines={1}>
                                        {profile?.username || 'User'}
                                    </Text>
                                    <TouchableOpacity onPress={() => handleNavigation('/profile-edit')}>
                                        <Text style={[styles.editProfileText, { color: theme.colors.primary }]}>Edit Profile</Text>
                                    </TouchableOpacity>
                                </View>
                            </>
                        ) : (
                            <Text style={[styles.headerTitle, { color: theme.colors.primary }]}>CineShelf</Text>
                        )}
                    </View>
                    <Pressable onPress={closeDrawer} style={styles.closeButton} hitSlop={10}>
                        <Ionicons name="close-circle" size={32} color={theme.colors.text} />
                    </Pressable>
                </View>

                {/* Content Section */}
                <View style={styles.content}>
                    {user && (
                        <View style={styles.statsContainer}>
                            <View style={[styles.statItem, { backgroundColor: theme.colors.background }]}>
                                <Text style={[styles.statNumber, { color: theme.colors.primary }]}>
                                    {watchlist.length}
                                </Text>
                                <Text style={[styles.statLabel, { color: theme.colors.secondary }]}>
                                    Movies in Watchlist
                                </Text>
                            </View>
                        </View>
                    )}

                    <View style={styles.menuContainer}>
                        <Pressable
                            style={({ pressed }) => [
                                styles.menuItem,
                                { backgroundColor: pressed ? theme.colors.border : 'transparent' },
                            ]}
                            onPress={() => handleNavigation('/genre-picker')}
                        >
                            <Ionicons name="grid-outline" size={24} color={theme.colors.text} />
                            <Text style={[styles.menuText, { color: theme.colors.text }]}>Pick Genres</Text>
                        </Pressable>

                        <Pressable
                            style={({ pressed }) => [
                                styles.menuItem,
                                { backgroundColor: pressed ? theme.colors.border : 'transparent' },
                            ]}
                            onPress={() => handleNavigation('/ai-recommend')}
                        >
                            <Ionicons name="sparkles-outline" size={24} color={theme.colors.text} />
                            <Text style={[styles.menuText, { color: theme.colors.text }]}>AI Assistant</Text>
                        </Pressable>

                        <Pressable
                            style={({ pressed }) => [
                                styles.menuItem,
                                { backgroundColor: pressed ? theme.colors.border : 'transparent' },
                            ]}
                            onPress={() => handleNavigation('/settings')}
                            accessibilityRole="button" accessibilityLabel="Open settings"
                        >
                            <Ionicons name="settings-outline" size={24} color={theme.colors.text} />
                            <Text style={[styles.menuText, { color: theme.colors.text }]}>Settings</Text>
                        </Pressable>

                        <Pressable
                            style={({ pressed }) => [
                                styles.menuItem,
                                { backgroundColor: pressed ? theme.colors.border : 'transparent' },
                            ]}
                            onPress={() => handleNavigation('/about')}
                        >
                            <Ionicons name="information-circle-outline" size={24} color={theme.colors.text} />
                            <Text style={[styles.menuText, { color: theme.colors.text }]}>About</Text>
                        </Pressable>
                    </View>
                </View>

                {/* Footer Section */}
                <View style={[styles.footer, { borderTopColor: theme.colors.border, marginBottom: insets.bottom }]}>
                    {user ? (
                        <Pressable
                            style={({ pressed }) => [
                                styles.logoutButton,
                                { backgroundColor: pressed ? theme.colors.error + '20' : 'transparent' }
                            ]}
                            onPress={handleSignOut}
                        >
                            <Ionicons name="log-out-outline" size={24} color={theme.colors.error} />
                            <Text style={[styles.menuText, { color: theme.colors.error }]}>Sign Out</Text>
                        </Pressable>
                    ) : (
                        <Pressable
                            style={styles.menuItem}
                            onPress={() => handleNavigation('/auth')}
                        >
                            <Ionicons name="log-in-outline" size={24} color={theme.colors.primary} />
                            <Text style={[styles.menuText, { color: theme.colors.primary }]}>Sign In</Text>
                        </Pressable>
                    )}
                    <Text style={[styles.versionText, { color: theme.colors.secondary }]}>v1.0.0</Text>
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
        borderRightWidth: 1,
        shadowColor: '#000',
        shadowOffset: { width: 2, height: 0 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        elevation: 5,
        paddingTop: 0, // Remove padding top as we handle it in header
    },
    surface: { flex: 1, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 20,
        borderBottomWidth: 1,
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
        width: 48,
        height: 48,
        borderRadius: 24,
        overflow: 'hidden',
    },
    avatar: {
        width: '100%',
        height: '100%',
    },
    avatarPlaceholder: {
        width: '100%',
        height: '100%',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitials: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 20,
    },
    username: {
        fontSize: 18,
        fontWeight: 'bold',
        fontFamily: 'System',
        marginBottom: 2,
    },
    editProfileText: {
        fontSize: 12,
        fontWeight: '600',
        fontFamily: 'System',
        marginTop: 2,
    },
    email: {
        fontSize: 12,
        fontFamily: 'System',
    },
    headerTitle: {
        fontSize: 24,
        fontWeight: 'bold',
        fontFamily: 'System',
    },
    closeButton: {
        padding: 4,
        marginLeft: 8,
    },
    content: {
        flex: 1,
        paddingVertical: 20,
    },
    statsContainer: {
        paddingHorizontal: 20,
        marginBottom: 24,
    },
    statItem: {
        padding: 16,
        borderRadius: 12,
        alignItems: 'center',
        flexDirection: 'row',
        gap: 12,
    },
    statNumber: {
        fontSize: 24,
        fontWeight: 'bold',
        fontFamily: 'System',
    },
    statLabel: {
        fontSize: 14,
        fontFamily: 'System',
    },
    menuContainer: {
        gap: 4,
    },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 16,
        paddingHorizontal: 24,
        gap: 16,
    },
    logoutButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 16,
        paddingHorizontal: 24,
        gap: 16,
        width: '100%',
    },
    menuText: {
        fontSize: 16,
        fontWeight: '500',
        fontFamily: 'System',
    },
    footer: {
        paddingVertical: 20,
        borderTopWidth: 1,
        alignItems: 'center',
    },
    versionText: {
        fontSize: 12,
        marginTop: 12,
    }
});

