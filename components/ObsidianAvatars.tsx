import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';

export const AVATAR_IDS = [1, 2, 3, 4] as const;

/**
 * Restrained abstract geometric cinema avatars (preserving avatarId 1–4 compatibility).
 */
export function ObsidianAvatar({ id, size = 44 }: { id?: number | string | null; size?: number }) {
    const { theme: { colors } } = useTheme();
    const num = Number(id) || 1;
    const scale = size / 44;

    return (
        <View
            style={[
                styles.frame,
                {
                    width: size,
                    height: size,
                    borderRadius: Math.round(size * 0.24),
                    backgroundColor: colors.elevated,
                    borderColor: colors.rim,
                },
            ]}
        >
            <View style={{ transform: [{ scale }], width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                {num === 1 && (
                    <>
                        <View style={[styles.ringOuter, { borderColor: colors.primary }]} />
                        <View style={[styles.dotCenter, { backgroundColor: colors.accentWarm }]} />
                    </>
                )}
                {num === 2 && (
                    <>
                        <View style={[styles.horizonBar, { backgroundColor: colors.primary }]} />
                        <View style={[styles.horizonSub, { backgroundColor: colors.secondary }]} />
                        <View style={[styles.horizonDot, { backgroundColor: colors.accentWarm }]} />
                    </>
                )}
                {num === 3 && (
                    <View style={styles.splitWrap}>
                        <View style={[styles.splitLeft, { backgroundColor: colors.primary }]} />
                        <View style={[styles.splitRight, { borderColor: colors.secondary }]} />
                    </View>
                )}
                {num === 4 && (
                    <>
                        <View style={[styles.crescentOuter, { backgroundColor: colors.primary }]} />
                        <View style={[styles.crescentCut, { backgroundColor: colors.elevated }]} />
                    </>
                )}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    frame: {
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    ringOuter: {
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 2,
    },
    dotCenter: {
        position: 'absolute',
        width: 6,
        height: 6,
        borderRadius: 3,
    },
    horizonBar: {
        width: 24,
        height: 3,
        borderRadius: 1.5,
    },
    horizonSub: {
        width: 16,
        height: 2,
        borderRadius: 1,
        marginTop: 5,
        opacity: 0.7,
    },
    horizonDot: {
        position: 'absolute',
        top: 11,
        width: 5,
        height: 5,
        borderRadius: 2.5,
    },
    splitWrap: {
        flexDirection: 'row',
        gap: 4,
        alignItems: 'center',
    },
    splitLeft: {
        width: 9,
        height: 20,
        borderRadius: 2,
    },
    splitRight: {
        width: 9,
        height: 20,
        borderRadius: 2,
        borderWidth: 1.5,
    },
    crescentOuter: {
        width: 20,
        height: 20,
        borderRadius: 10,
    },
    crescentCut: {
        position: 'absolute',
        width: 16,
        height: 16,
        borderRadius: 8,
        transform: [{ translateX: 5 }, { translateY: -3 }],
    },
});
