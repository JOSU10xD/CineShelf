import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentProps } from 'react';
import React, { useEffect } from 'react';
import { Platform, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
    Extrapolation,
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDrawer } from '../contexts/DrawerContext';
import { useTheme } from '../contexts/ThemeContext';

export const obsidian = {
    gutter: 20,
    radiusSm: 8,
    radiusPoster: 9,
    radiusMd: 11,
    radiusLg: 16,
    railRadius: 18,
    railHeight: 58,
    railLift: 12,
    clearance: 28,
    springSnappy: { damping: 24, stiffness: 320, mass: 0.8 },
    springGentle: { damping: 22, stiffness: 260, mass: 0.9 },
} as const;

export const obsidianMark = require('../assets/images/cineshelf-mark.png');

export const useRailClearance = () =>
    useSafeAreaInsets().bottom + obsidian.railHeight + obsidian.railLift + obsidian.clearance;

/**
 * Lightweight multi-stop fade scrim above the floating Liquid Glass navigation rail.
 */
export function BottomScrim() {
    const { theme } = useTheme();
    const insets = useSafeAreaInsets();
    const height = insets.bottom + obsidian.railHeight + obsidian.railLift + 36;
    const bg = theme.colors.background;

    if (Platform.OS === 'web') {
        return (
            <View
                pointerEvents="none"
                style={[
                    styles.scrimBase,
                    {
                        height,
                        backgroundImage: `linear-gradient(180deg, transparent 0%, ${bg}CC 52%, ${bg} 100%)`,
                    } as unknown as ViewStyle,
                ]}
            />
        );
    }

    return (
        <LinearGradient
            pointerEvents="none"
            colors={[`${bg}00`, `${bg}B8`, bg]}
            locations={[0, 0.52, 1]}
            style={[styles.scrimBase, { height }]}
        />
    );
}

/**
 * Tactile UI-thread pressable with restrained scale and touch-reactive optical highlight.
 * Uses `containerStyle` on the outer Animated.View so flex/width sizing works in row layouts.
 */
export function ObsidianPressable({
    children,
    onPress,
    disabled,
    style,
    containerStyle,
    accessibilityLabel,
    accessibilityRole = 'button',
    accessibilityState,
    scaleTo = 0.975,
}: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    style?: StyleProp<ViewStyle>;
    containerStyle?: StyleProp<ViewStyle>;
    accessibilityLabel?: string;
    accessibilityRole?: 'button' | 'tab' | 'link';
    accessibilityState?: { selected?: boolean; disabled?: boolean };
    scaleTo?: number;
}) {
    const { reducedMotion, effectMode } = useTheme();
    const scale = useSharedValue(1);
    const sheen = useSharedValue(0);

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }));

    const rimStyle = useAnimatedStyle(() => ({
        opacity: sheen.value,
    }));

    return (
        <Animated.View style={[animatedStyle, containerStyle]}>
            <Pressable
                accessibilityRole={accessibilityRole}
                accessibilityLabel={accessibilityLabel}
                accessibilityState={accessibilityState}
                disabled={disabled}
                onPress={onPress}
                onPressIn={() => {
                    if (!reducedMotion && !disabled) {
                        scale.value = withTiming(scaleTo, { duration: 90 });
                        if (effectMode !== 'performance') {
                            sheen.value = withTiming(1, { duration: 90 });
                        }
                    }
                }}
                onPressOut={() => {
                    if (!reducedMotion) {
                        scale.value = withSpring(1, obsidian.springSnappy);
                        sheen.value = withTiming(0, { duration: 180 });
                    }
                }}
                style={({ pressed }) => [
                    disabled && { opacity: 0.45 },
                    pressed && reducedMotion && { opacity: 0.72 },
                    style,
                ]}
            >
                {children}
                {!reducedMotion && effectMode !== 'performance' && (
                    <Animated.View pointerEvents="none" style={[styles.pressSheen, rimStyle]} />
                )}
            </Pressable>
        </Animated.View>
    );
}

export function ObsidianButton({
    label,
    onPress,
    icon,
    primary,
    selected,
    disabled,
    style,
    containerStyle,
}: {
    label: string;
    onPress: () => void;
    icon?: ComponentProps<typeof Ionicons>['name'];
    primary?: boolean;
    selected?: boolean;
    disabled?: boolean;
    style?: StyleProp<ViewStyle>;
    containerStyle?: StyleProp<ViewStyle>;
}) {
    const { theme: { colors } } = useTheme();
    const ink = primary ? colors.onPrimary : selected ? colors.primary : colors.text;
    const bg = primary ? colors.primary : selected ? colors.selection : colors.card;
    const borderColor = primary ? colors.primary : selected ? colors.rim : colors.border;

    return (
        <ObsidianPressable
            onPress={onPress}
            disabled={disabled}
            accessibilityLabel={label}
            accessibilityState={{ selected, disabled }}
            containerStyle={containerStyle}
            style={[
                styles.button,
                { backgroundColor: bg, borderColor },
                style,
            ]}
        >
            {!!icon && <Ionicons name={icon} size={18} color={ink} />}
            <Text style={[styles.buttonText, { color: ink }]} numberOfLines={1}>
                {label}
            </Text>
        </ObsidianPressable>
    );
}

export function ObsidianBookmarkButton({
    saved,
    onPress,
    label,
    compact = false,
}: {
    saved: boolean;
    onPress: () => void;
    label: string;
    compact?: boolean;
}) {
    const { theme: { colors }, reducedMotion } = useTheme();
    const bounce = useSharedValue(1);

    useEffect(() => {
        if (reducedMotion) return;
        bounce.value = withSequence(
            withTiming(0.84, { duration: 75 }),
            withSpring(1.08, { damping: 14, stiffness: 360 }),
            withSpring(1, obsidian.springSnappy),
        );
    }, [saved, reducedMotion, bounce]);

    const iconStyle = useAnimatedStyle(() => ({
        transform: [{ scale: bounce.value }],
    }));

    return (
        <ObsidianPressable
            onPress={onPress}
            accessibilityLabel={label}
            accessibilityState={{ selected: saved }}
            style={[
                compact ? styles.bookmarkCompact : styles.bookmarkPill,
                {
                    backgroundColor: saved ? colors.selection : 'transparent',
                    borderColor: saved ? colors.rim : colors.border,
                },
            ]}
        >
            <Animated.View style={iconStyle}>
                <Ionicons
                    name={saved ? 'bookmark' : 'bookmark-outline'}
                    size={17}
                    color={saved ? colors.primary : colors.secondary}
                />
            </Animated.View>
            {!compact && (
                <Text style={[styles.bookmarkText, { color: saved ? colors.primary : colors.secondary }]}>
                    {saved ? 'Saved' : 'Save'}
                </Text>
            )}
        </ObsidianPressable>
    );
}

/**
 * Approved Concept 2: Curated Spine Shelf geometric mark.
 * Three minimal archive spines resting on a crisp shelf line, center spine tilted ~9deg.
 */
export function CuratedSpineMark({ size = 26, color, badge = true }: { size?: number; color?: string; badge?: boolean }) {
    const { theme: { colors } } = useTheme();
    const ink = color || colors.text;
    const cutout = badge ? 'rgba(12, 13, 18, 0.85)' : colors.background;
    const scale = size / 26;

    return (
        <View
            style={[
                styles.spineMarkWrap,
                { width: size, height: size },
                badge && {
                    borderRadius: Math.round(6 * scale),
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: 'rgba(255,255,255,0.2)',
                    backgroundColor: 'rgba(14, 15, 20, 0.78)',
                },
            ]}
        >
            <View style={{ transform: [{ scale }], alignItems: 'center' }}>
                <View style={styles.spinesRow}>
                    <View style={[styles.spine, { backgroundColor: ink }]}>
                        <View style={[styles.spineNotchTop, { backgroundColor: cutout }]} />
                        <View style={[styles.spineNotchBottom, { backgroundColor: cutout }]} />
                    </View>
                    <View style={[styles.spine, styles.spineTilted, { backgroundColor: ink }]}>
                        <View style={[styles.spineNotchTop, { backgroundColor: cutout }]} />
                        <View style={[styles.spineNotchBottom, { backgroundColor: cutout }]} />
                    </View>
                    <View style={[styles.spine, { backgroundColor: ink }]}>
                        <View style={[styles.spineNotchTop, { backgroundColor: cutout }]} />
                        <View style={[styles.spineNotchBottom, { backgroundColor: cutout }]} />
                    </View>
                </View>
                <View style={[styles.shelfLine, { backgroundColor: ink }]} />
            </View>
        </View>
    );
}

export function SpineMorphButton({ lightOverride = false }: { lightOverride?: boolean }) {
    const { isOpen, toggleDrawer, drawerProgress } = useDrawer();
    const { theme: { colors }, reducedMotion } = useTheme();
    const useLight = lightOverride && !isOpen;
    const ink = useLight ? '#F5F6F8' : colors.text;
    const cutout = useLight ? 'rgba(11,12,16,0.85)' : (isOpen ? colors.card : colors.background);

    const badgeStyle = useAnimatedStyle(() => ({
        opacity: lightOverride ? interpolate(drawerProgress.value, [0, 0.35], [1, 0], Extrapolation.CLAMP) : 0,
    }));

    const leftSpineStyle = useAnimatedStyle(() => {
        const p = drawerProgress.value;
        return {
            transform: [
                { translateX: interpolate(p, [0.2, 1], [0, 5.6], Extrapolation.CLAMP) },
                { rotate: `${interpolate(p, [0.2, 1], [0, 45], Extrapolation.CLAMP)}deg` },
                { scaleY: interpolate(p, [0.2, 1], [1, 1.22], Extrapolation.CLAMP) },
            ],
        };
    });

    const centerSpineStyle = useAnimatedStyle(() => {
        const p = drawerProgress.value;
        return {
            opacity: interpolate(p, [0, 0.45], [1, 0], Extrapolation.CLAMP),
            transform: [
                { rotate: `${interpolate(p, [0, 0.45], [-9, 0], Extrapolation.CLAMP)}deg` },
                { translateY: interpolate(p, [0, 0.45], [-0.3, 2], Extrapolation.CLAMP) },
                { scaleY: interpolate(p, [0, 0.45], [1, 0.1], Extrapolation.CLAMP) },
            ],
        };
    });

    const rightSpineStyle = useAnimatedStyle(() => {
        const p = drawerProgress.value;
        return {
            transform: [
                { translateX: interpolate(p, [0.2, 1], [0, -5.6], Extrapolation.CLAMP) },
                { rotate: `${interpolate(p, [0.2, 1], [0, -45], Extrapolation.CLAMP)}deg` },
                { scaleY: interpolate(p, [0.2, 1], [1, 1.22], Extrapolation.CLAMP) },
            ],
        };
    });

    const shelfStyle = useAnimatedStyle(() => {
        const p = drawerProgress.value;
        return {
            opacity: interpolate(p, [0, 0.48], [1, 0], Extrapolation.CLAMP),
            transform: [{ scaleX: interpolate(p, [0, 0.48], [1, 0.05], Extrapolation.CLAMP) }],
        };
    });

    const notchStyle = useAnimatedStyle(() => ({
        opacity: interpolate(drawerProgress.value, [0, 0.32], [0.9, 0], Extrapolation.CLAMP),
    }));

    return (
        <ObsidianPressable
            onPress={toggleDrawer}
            accessibilityRole="button"
            accessibilityLabel={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
            accessibilityState={{ selected: isOpen }}
            scaleTo={reducedMotion ? 1 : 0.94}
            style={styles.spineMorphTouch}
        >
            <Animated.View pointerEvents="none" style={[styles.spineMorphBadgeBg, badgeStyle]} />
            <View style={{ transform: [{ scale: 1.15 }], alignItems: 'center' }}>
                <View style={styles.spinesRow}>
                    <Animated.View style={[styles.spine, { backgroundColor: ink }, leftSpineStyle]}>
                        <Animated.View style={[styles.spineNotchTop, { backgroundColor: cutout }, notchStyle]} />
                        <Animated.View style={[styles.spineNotchBottom, { backgroundColor: cutout }, notchStyle]} />
                    </Animated.View>
                    <Animated.View style={[styles.spine, { backgroundColor: ink }, centerSpineStyle]}>
                        <Animated.View style={[styles.spineNotchTop, { backgroundColor: cutout }, notchStyle]} />
                        <Animated.View style={[styles.spineNotchBottom, { backgroundColor: cutout }, notchStyle]} />
                    </Animated.View>
                    <Animated.View style={[styles.spine, { backgroundColor: ink }, rightSpineStyle]}>
                        <Animated.View style={[styles.spineNotchTop, { backgroundColor: cutout }, notchStyle]} />
                        <Animated.View style={[styles.spineNotchBottom, { backgroundColor: cutout }, notchStyle]} />
                    </Animated.View>
                </View>
                <Animated.View style={[styles.shelfLine, { backgroundColor: ink }, shelfStyle]} />
            </View>
        </ObsidianPressable>
    );
}

export function ObsidianBrandLockup({ lightOverride = false }: { lightOverride?: boolean }) {
    const { theme: { colors } } = useTheme();
    const ink = lightOverride ? '#F5F6F8' : colors.text;
    return (
        <View style={styles.brandRow}>
            <CuratedSpineMark size={26} color={ink} />
            <Text style={[styles.brandWordmark, { color: ink }]}>CineShelf</Text>
        </View>
    );
}

export function ObsidianHeader({
    title,
    subtitle,
    right,
}: {
    title: string;
    subtitle?: string;
    right?: React.ReactNode;
}) {
    const { theme: { colors } } = useTheme();
    return (
        <View style={styles.headerWrap}>
            <View style={{ flex: 1 }}>
                {!!subtitle && (
                    <Text style={[styles.eyebrow, { color: colors.secondary }]}>{subtitle}</Text>
                )}
                <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                    {title}
                </Text>
            </View>
            {right}
        </View>
    );
}

const styles = StyleSheet.create({
    scrimBase: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 10,
    },
    pressSheen: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: obsidian.radiusSm,
        borderCurve: 'continuous',
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.28)',
        backgroundColor: 'rgba(255,255,255,0.03)',
    },
    spineMorphTouch: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: obsidian.radiusSm,
        borderCurve: 'continuous',
        overflow: 'hidden',
    },
    spineMorphBadgeBg: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: obsidian.radiusSm,
        borderCurve: 'continuous',
        backgroundColor: 'rgba(8, 9, 12, 0.56)',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    headerWrap: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: 12,
        marginBottom: 14,
    },
    eyebrow: {
        fontSize: 11,
        lineHeight: 14,
        fontWeight: '600',
        letterSpacing: 1.1,
        textTransform: 'uppercase',
        marginBottom: 3,
    },
    title: {
        fontSize: 28,
        lineHeight: 32,
        fontWeight: '700',
        letterSpacing: -0.8,
    },
    button: {
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: obsidian.radiusMd,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 7,
    },
    buttonText: {
        fontSize: 14,
        lineHeight: 18,
        fontWeight: '600',
        letterSpacing: -0.1,
    },
    bookmarkCompact: {
        minWidth: 44,
        minHeight: 44,
        borderRadius: obsidian.radiusSm,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bookmarkPill: {
        minHeight: 36,
        minWidth: 44,
        paddingHorizontal: 10,
        borderRadius: obsidian.radiusSm,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
    },
    bookmarkText: {
        fontSize: 12,
        fontWeight: '600',
    },
    brandRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
    },
    spineMarkWrap: {
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    spinesRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 2.2,
        height: 13,
    },
    spine: {
        width: 3.4,
        height: 12,
        borderRadius: 0.8,
        justifyContent: 'space-between',
        paddingVertical: 2,
        alignItems: 'center',
    },
    spineTilted: {
        height: 12.2,
        transform: [{ rotate: '-9deg' }, { translateY: -0.3 }],
    },
    spineNotchTop: {
        width: 2,
        height: 1,
        opacity: 0.9,
    },
    spineNotchBottom: {
        width: 1.6,
        height: 1,
        opacity: 0.75,
    },
    shelfLine: {
        width: 16,
        height: 1.5,
        borderRadius: 1,
        marginTop: 1.6,
    },
    brandWordmark: {
        fontSize: 18,
        fontWeight: '600',
        letterSpacing: -0.5,
    },
});
