import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { GlassSurface } from '../../components/GlassSurface';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDrawer } from '../../contexts/DrawerContext';
import { useTheme } from '../../contexts/ThemeContext';

export default function TabLayout() {
    const { theme, reducedMotion } = useTheme();
    const { openDrawer } = useDrawer();
    const insets = useSafeAreaInsets();

    return (
        <Tabs screenOptions={{
            sceneStyle: { backgroundColor: theme.colors.background },
            tabBarActiveTintColor: theme.colors.tabBarActive,
            tabBarInactiveTintColor: theme.colors.tabBarInactive,
            headerStyle: { backgroundColor: theme.colors.headerBackground },
            headerShadowVisible: false,
            headerTintColor: theme.colors.text,
            tabBarStyle: {
                backgroundColor: theme.colors.tabBar,
                borderTopColor: theme.colors.border,
                height: 57 + insets.bottom,
                paddingTop: 4,
                paddingBottom: Math.max(insets.bottom, 6),
            },
            tabBarBackground: () => <GlassSurface style={styles.tabMaterial} />,
            tabBarLabelStyle: styles.label,
            tabBarIconStyle: styles.tabIcon,
            animation: reducedMotion ? 'none' : 'fade',
            headerLeft: () => (
                <Pressable onPress={openDrawer} style={styles.menu} accessibilityRole="button" accessibilityLabel="Open navigation">
                    <Ionicons name="menu-outline" size={27} color={theme.colors.headerText} />
                </Pressable>
            ),
        }}>
            <Tabs.Screen name="discover" options={{
                title: 'Discover',
                headerTitle: () => <Text style={[styles.brand, { color: theme.colors.text }]}>Cine<Text style={{ color: theme.colors.primary }}>Shelf</Text></Text>,
                tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? 'compass' : 'compass-outline'} color={color} size={size} />,
            }} />
            <Tabs.Screen name="search" options={{
                title: 'Search',
                tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? 'search' : 'search-outline'} color={color} size={size} />,
            }} />
            <Tabs.Screen name="watchlist" options={{
                title: 'Watchlist',
                tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? 'bookmark' : 'bookmark-outline'} color={color} size={size} />,
            }} />
        </Tabs>
    );
}

const styles = StyleSheet.create({
    menu: { width: 54, height: 44, justifyContent: 'center', alignItems: 'center' },
    brand: { fontSize: 21, fontWeight: '800', letterSpacing: -0.55 },
    label: { fontSize: 12, height: 16, lineHeight: 16, fontWeight: '600' },
    tabIcon: { height: 27 },
    tabMaterial: { ...StyleSheet.absoluteFillObject, borderRadius: 0, borderWidth: 0 },
});
