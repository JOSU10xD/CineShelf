import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ObsidianHeader, ObsidianPressable, obsidian, useRailClearance } from '../../../components/ObsidianUI';
import { useApp } from '../../../contexts/AppContext';
import { useProfile } from '../../../contexts/ProfileContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { useAuth } from '../../../hooks/useAuth';

export default function YouScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { user } = useAuth();
    const { profile } = useProfile();
    const { watchlist } = useApp();
    const { theme: { colors } } = useTheme();
    const clearance = useRailClearance();
    const guest = user?.uid.startsWith('guest_');

    const actions = [
        { label: 'Appearance & backups', sub: 'Theme, Liquid Glass & Watchlist JSON', icon: 'options-outline' as const, onPress: () => router.push('/you/appearance') },
        { label: 'Edit profile', sub: 'Display name & avatar', icon: 'person-outline' as const, onPress: () => router.push('/profile-edit') },
        { label: 'Tune recommendations', sub: 'Genres, moods & AI taste prompt', icon: 'sparkles-outline' as const, onPress: () => router.push({ pathname: '/profile-setup', params: { initialStep: 'taste' } }) },
        { label: 'About CineShelf', sub: 'Version & attribution', icon: 'information-circle-outline' as const, onPress: () => router.push('/about') },
    ];

    return (
        <ScrollView
            style={{ backgroundColor: colors.background }}
            contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: clearance }]}
            showsVerticalScrollIndicator={false}
        >
            <ObsidianHeader title="You" subtitle="Personal archive" />

            <View style={[styles.accountCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View pointerEvents="none" style={[styles.topRim, { backgroundColor: colors.rim }]} />
                <View style={styles.accountTop}>
                    <View style={{ flex: 1 }}>
                        <Text style={[styles.name, { color: colors.text }]}>
                            {profile?.username || (guest ? 'Guest collection' : 'Your profile')}
                        </Text>
                        <Text style={[styles.accountSub, { color: colors.secondary }]}>
                            {guest ? 'Stored locally on this device.' : 'Synced across sessions when connected.'}
                        </Text>
                    </View>
                    <View style={[styles.countBadge, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
                        <Text style={[styles.countNum, { color: colors.primary }]}>{watchlist.length}</Text>
                        <Text style={[styles.countLabel, { color: colors.secondary }]}>Saved</Text>
                    </View>
                </View>
            </View>

            <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {actions.map((item, idx) => (
                    <ObsidianPressable
                        key={item.label}
                        onPress={item.onPress}
                        accessibilityLabel={item.label}
                        style={[
                            styles.row,
                            idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                        ]}
                    >
                        <View style={[styles.iconBox, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
                            <Ionicons name={item.icon} size={18} color={colors.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.rowTitle, { color: colors.text }]}>{item.label}</Text>
                            <Text style={[styles.rowSub, { color: colors.secondary }]}>{item.sub}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
                    </ObsidianPressable>
                ))}
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    content: {
        paddingHorizontal: obsidian.gutter,
        gap: 14,
    },
    accountCard: {
        padding: 16,
        borderRadius: obsidian.radiusLg,
        borderWidth: StyleSheet.hairlineWidth,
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
    accountTop: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    name: {
        fontSize: 20,
        lineHeight: 24,
        fontWeight: '700',
        letterSpacing: -0.4,
    },
    accountSub: {
        fontSize: 13,
        marginTop: 4,
    },
    countBadge: {
        minWidth: 64,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: obsidian.radiusMd,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
    },
    countNum: {
        fontSize: 18,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
    },
    countLabel: {
        fontSize: 11,
        marginTop: 1,
    },
    group: {
        borderRadius: obsidian.radiusLg,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 13,
        gap: 12,
        minHeight: 60,
    },
    iconBox: {
        width: 34,
        height: 34,
        borderRadius: 8,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowTitle: {
        fontSize: 15,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    rowSub: {
        fontSize: 12,
        marginTop: 1,
    },
});
