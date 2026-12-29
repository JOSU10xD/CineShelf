import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientLightSpill } from '../components/ObsidianEffects';
import { obsidian } from '../components/ObsidianUI';
import { useTheme } from '../contexts/ThemeContext';

export default function About() {
    const { theme } = useTheme();
    const { colors } = theme;
    const router = useRouter();
    const insets = useSafeAreaInsets();

    return (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
            <AmbientLightSpill height={220} />
            <View style={[styles.header, { borderBottomColor: colors.border, paddingTop: insets.top + 8 }]}>
                <Pressable onPress={() => router.back()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Close">
                    <Ionicons name="close" size={22} color={colors.text} />
                </Pressable>
                <Text style={[styles.headerTitle, { color: colors.text }]}>About</Text>
                <View style={{ width: 44 }} />
            </View>

            <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}>
                <View style={[styles.logoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Image source={require('../assets/images/cineshelf-icon.png')} style={styles.iconImage} contentFit="cover" />
                </View>

                <Text style={[styles.appName, { color: colors.text }]}>CineShelf</Text>
                <Text style={[styles.version, { color: colors.secondary }]}>Version 2.0.0 · Obsidian Edition</Text>

                <Text style={[styles.description, { color: colors.text }]}>
                    CineShelf is your personal cinema and television companion. Discover tailored films, curate your Watchlist with precision, and keep your collection accessible everywhere.
                </Text>

                <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={[styles.infoTitle, { color: colors.text }]}>Catalog Attribution</Text>
                    <Text style={[styles.infoText, { color: colors.secondary }]}>
                        Film and television metadata, stills, and cast credits provided by TMDb.
                    </Text>
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 10,
        paddingHorizontal: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    headerTitle: { fontSize: 16, fontWeight: '600' },
    backButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    content: {
        alignItems: 'center',
        paddingHorizontal: obsidian.gutter,
        paddingTop: 32,
    },
    logoCard: {
        padding: 10,
        borderRadius: 24,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        marginBottom: 20,
        overflow: 'hidden',
    },
    iconImage: {
        width: 84,
        height: 84,
        borderRadius: 18,
        borderCurve: 'continuous',
    },
    appName: {
        fontSize: 28,
        fontWeight: '700',
        letterSpacing: -0.7,
        marginBottom: 4,
    },
    version: {
        fontSize: 13,
        marginBottom: 24,
    },
    description: {
        fontSize: 15,
        textAlign: 'center',
        lineHeight: 23,
        opacity: 0.9,
        marginBottom: 28,
    },
    infoCard: {
        width: '100%',
        padding: 16,
        borderRadius: obsidian.radiusMd,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        gap: 4,
    },
    infoTitle: { fontSize: 14, fontWeight: '600' },
    infoText: { fontSize: 13, lineHeight: 19 },
});
