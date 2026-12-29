import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import { useLinkBuilder } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Keyboard, LayoutChangeEvent, Platform, StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from '../../components/GlassSurface';
import { BottomScrim, obsidian } from '../../components/ObsidianUI';
import { useTheme } from '../../contexts/ThemeContext';

const items = {
    discover: { title: 'Discover', icon: 'compass-outline', activeIcon: 'compass' },
    search: { title: 'Search', icon: 'search-outline', activeIcon: 'search' },
    watchlist: { title: 'Watchlist', icon: 'bookmark-outline', activeIcon: 'bookmark' },
    you: { title: 'You', icon: 'person-outline', activeIcon: 'person' },
} as const;

const tabOrder: (keyof typeof items)[] = ['discover', 'search', 'watchlist', 'you'];

function TabIcon({
    name,
    color,
    selected,
    reducedMotion,
}: {
    name: React.ComponentProps<typeof Ionicons>['name'];
    color: string;
    selected: boolean;
    reducedMotion: boolean;
}) {
    const scale = useSharedValue(1);
    useEffect(() => {
        if (!selected || reducedMotion) return;
        scale.value = withSequence(
            withTiming(0.88, { duration: 70 }),
            withSpring(1.08, obsidian.springSnappy),
            withSpring(1, obsidian.springSnappy),
        );
    }, [selected, reducedMotion, scale]);

    const animStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }));

    return (
        <Animated.View style={animStyle}>
            <Ionicons name={name} color={color} size={19} />
        </Animated.View>
    );
}

function ObsidianRail({ state, navigation }: BottomTabBarProps) {
    const { theme, reducedMotion } = useTheme();
    const { colors } = theme;
    const insets = useSafeAreaInsets();
    const { buildHref } = useLinkBuilder();
    const [keyboard, setKeyboard] = useState(false);
    const [railWidth, setRailWidth] = useState(0);

    const visibleRoutes = state.routes.filter(r => r.name in items);
    const activeRoute = state.routes[state.index];
    const activeVisibleIndex = Math.max(0, visibleRoutes.findIndex(r => r.key === activeRoute?.key));
    const slotWidth = railWidth > 8 ? (railWidth - 8) / Math.max(1, visibleRoutes.length) : 0;

    const indicatorX = useSharedValue(0);

    useEffect(() => {
        if (slotWidth <= 0) return;
        const target = activeVisibleIndex * slotWidth;
        indicatorX.value = reducedMotion ? target : withSpring(target, obsidian.springSnappy);
    }, [activeVisibleIndex, slotWidth, reducedMotion, indicatorX]);

    useEffect(() => {
        if (Platform.OS === 'web') return;
        const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboard(true));
        const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(false));
        return () => { show.remove(); hide.remove(); };
    }, []);

    const indicatorStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: indicatorX.value }],
    }));

    if (keyboard) return null;

    const handleLayout = (e: LayoutChangeEvent) => {
        const nextWidth = e.nativeEvent.layout.width;
        if (Math.abs(nextWidth - railWidth) > 1) setRailWidth(nextWidth);
    };

    return (
        <>
            <BottomScrim />
            <GlassSurface
                sweep
                onLayout={handleLayout}
                style={[styles.rail, { bottom: insets.bottom + obsidian.railLift }]}
                accessibilityRole="tablist"
            >
                {slotWidth > 0 && (
                    <Animated.View
                        pointerEvents="none"
                        style={[
                            styles.activePill,
                            {
                                width: slotWidth,
                                backgroundColor: colors.selection,
                                borderColor: colors.rim,
                            },
                            indicatorStyle,
                        ]}
                    />
                )}
                {tabOrder.map(name => {
                    const route = state.routes.find(r => r.name === name);
                    if (!route) return null;
                    const item = items[name];
                    const selected = activeRoute?.key === route.key;
                    const color = selected ? colors.primary : colors.secondary;
                    return (
                        <PlatformPressable
                            key={route.key}
                            href={buildHref(route.name, route.params)}
                            role="tab"
                            accessibilityLabel={item.title}
                            aria-selected={selected}
                            accessibilityState={{ selected }}
                            onPress={() => {
                                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                                if (!selected && !event.defaultPrevented) {
                                    if (Platform.OS === 'ios') void Haptics.selectionAsync().catch(() => {});
                                    navigation.navigate(route.name, route.params);
                                }
                            }}
                            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                            style={styles.tab}
                        >
                            <TabIcon
                                name={selected ? item.activeIcon : item.icon}
                                color={color}
                                selected={selected}
                                reducedMotion={reducedMotion}
                            />
                            <Text style={[styles.label, { color, fontWeight: selected ? '600' : '500' }]}>
                                {item.title}
                            </Text>
                        </PlatformPressable>
                    );
                })}
            </GlassSurface>
        </>
    );
}

export default function TabLayout() {
    const { theme, reducedMotion } = useTheme();
    const { colors } = theme;
    return (
        <Tabs
            initialRouteName="discover"
            tabBar={props => <ObsidianRail {...props} />}
            screenOptions={{
                headerShown: false,
                sceneStyle: { backgroundColor: colors.background },
                animation: reducedMotion ? 'none' : 'fade',
            }}
        >
            <Tabs.Screen name="discover" options={{ title: 'Discover' }} />
            <Tabs.Screen name="search" options={{ title: 'Search' }} />
            <Tabs.Screen name="watchlist" options={{ title: 'Watchlist' }} />
            <Tabs.Screen name="you" options={{ title: 'You' }} />
        </Tabs>
    );
}

const styles = StyleSheet.create({
    rail: {
        position: 'absolute',
        left: 16,
        right: 16,
        flexDirection: 'row',
        alignItems: 'center',
        height: obsidian.railHeight,
        borderRadius: obsidian.railRadius,
        borderCurve: 'continuous',
        padding: 4,
        zIndex: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.42,
        shadowRadius: 20,
        elevation: 8,
    },
    activePill: {
        position: 'absolute',
        left: 4,
        top: 4,
        bottom: 4,
        borderRadius: 12,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
    },
    tab: {
        flex: 1,
        minHeight: 44,
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        zIndex: 1,
    },
    label: {
        fontSize: 11,
        lineHeight: 14,
        letterSpacing: -0.1,
    },
});
