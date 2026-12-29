import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleProp, StyleSheet, ViewStyle, useWindowDimensions } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../contexts/ThemeContext';

const CINEMA_PALETTE = [
    '#C9A26A', // Warm tungsten amber
    '#7E9BB8', // Anamorphic steel blue
    '#A87B6C', // Terracotta film print
    '#7E9E8B', // Archival sage
    '#9A86B5', // Nocturne violet
    '#B88C5E', // Copper projector glow
];

const tintCache = new Map<string, string>();

/**
 * Deterministic, bounded artwork-derived accent color.
 * Cached to avoid repeated computation across renders.
 */
export function deriveArtworkTint(seed?: string | number | null, fallback = '#C9A26A'): string {
    if (!seed) return fallback;
    const key = String(seed);
    const cached = tintCache.get(key);
    if (cached) return cached;
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
        hash = (hash * 31 + key.charCodeAt(i)) | 0;
    }
    const color = CINEMA_PALETTE[Math.abs(hash) % CINEMA_PALETTE.length];
    if (tintCache.size >= 120) {
        const oldest = tintCache.keys().next().value;
        if (oldest) tintCache.delete(oldest);
    }
    tintCache.set(key, color);
    return color;
}

/**
 * B. Ambient Light Spill
 * Artwork-derived accent lighting that blends naturally into surrounding surfaces
 * using native LinearGradient rather than hard rectangular overlays.
 */
export function AmbientLightSpill({
    tint,
    seed,
    height = 280,
}: {
    tint?: string;
    seed?: string | number | null;
    height?: number;
}) {
    const { theme, effectMode, reducedMotion } = useTheme();
    const breathe = useSharedValue(effectMode === 'enhanced' ? 0.24 : 0.16);
    const resolvedTint = useMemo(
        () => tint || deriveArtworkTint(seed, theme.colors.accentWarm),
        [tint, seed, theme.colors.accentWarm],
    );

    useEffect(() => {
        if (reducedMotion || effectMode !== 'enhanced') {
            cancelAnimation(breathe);
            breathe.value = effectMode === 'performance' ? 0 : 0.16;
            return;
        }
        const start = () => {
            breathe.value = withRepeat(
                withSequence(
                    withTiming(0.28, { duration: 3800, easing: Easing.inOut(Easing.sin) }),
                    withTiming(0.16, { duration: 3800, easing: Easing.inOut(Easing.sin) }),
                ),
                -1,
                false,
            );
        };
        if (Platform.OS === 'web' || AppState.currentState === 'active') start();
        const sub = AppState.addEventListener?.('change', state => {
            if (state === 'active') start();
            else cancelAnimation(breathe);
        });
        return () => {
            cancelAnimation(breathe);
            sub?.remove?.();
        };
    }, [effectMode, reducedMotion, breathe, resolvedTint]);

    const glowStyle = useAnimatedStyle(() => ({
        opacity: breathe.value,
    }));

    if (effectMode === 'performance') return null;

    return (
        <Animated.View pointerEvents="none" style={[styles.ambientWrap, { height }, glowStyle]}>
            <LinearGradient
                colors={[`${resolvedTint}66`, `${resolvedTint}22`, `${resolvedTint}00`]}
                locations={[0, 0.45, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
            />
        </Animated.View>
    );
}

/**
 * A. Cinematic Match Cut
 * Smooth cross-dissolve and subtle optical settle when featured artwork changes.
 */
export function CinematicMatchCut({
    cutKey,
    children,
    style,
}: {
    cutKey: string | number;
    children: React.ReactNode;
    style?: StyleProp<ViewStyle>;
}) {
    const { reducedMotion, effectMode } = useTheme();
    const opacity = useSharedValue(1);
    const scale = useSharedValue(1);

    useEffect(() => {
        if (reducedMotion || effectMode === 'performance') {
            opacity.value = 1;
            scale.value = 1;
            return;
        }
        opacity.value = 0.72;
        scale.value = 1.028;
        opacity.value = withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) });
        scale.value = withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) });
    }, [cutKey, reducedMotion, effectMode, opacity, scale]);

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [{ scale: scale.value }],
    }));

    return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/**
 * C. Film Gate Reveal
 * Brief, restrained exhibition entrance for key editorial sections.
 */
export function FilmGateReveal({
    triggerKey,
    delay = 0,
    children,
    style,
}: {
    triggerKey?: string | number;
    delay?: number;
    children: React.ReactNode;
    style?: StyleProp<ViewStyle>;
}) {
    const { reducedMotion, effectMode } = useTheme();
    const opacity = useSharedValue(reducedMotion || effectMode === 'performance' ? 1 : 0);
    const translateY = useSharedValue(reducedMotion || effectMode === 'performance' ? 0 : 10);

    useEffect(() => {
        if (reducedMotion || effectMode === 'performance') {
            opacity.value = 1;
            translateY.value = 0;
            return;
        }
        opacity.value = 0;
        translateY.value = 10;
        const duration = effectMode === 'enhanced' ? 360 : 240;
        const timer = setTimeout(() => {
            opacity.value = withTiming(1, { duration, easing: Easing.out(Easing.cubic) });
            translateY.value = withTiming(0, { duration, easing: Easing.out(Easing.cubic) });
        }, delay);
        return () => clearTimeout(timer);
    }, [triggerKey, delay, reducedMotion, effectMode, opacity, translateY]);

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [{ translateY: translateY.value }],
    }));

    return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/**
 * D. Kinetic Typography
 * Subtle coordinated vertical slide and opacity settle for titles and metadata.
 */
export function KineticTypography({
    triggerKey,
    children,
    style,
}: {
    triggerKey?: string | number;
    children: React.ReactNode;
    style?: StyleProp<ViewStyle>;
}) {
    const { reducedMotion, effectMode } = useTheme();
    const opacity = useSharedValue(1);
    const translateY = useSharedValue(0);

    useEffect(() => {
        if (reducedMotion || effectMode === 'performance') {
            opacity.value = 1;
            translateY.value = 0;
            return;
        }
        opacity.value = 0.25;
        translateY.value = 7;
        opacity.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
        translateY.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) });
    }, [triggerKey, reducedMotion, effectMode, opacity, translateY]);

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [{ translateY: translateY.value }],
    }));

    return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/**
 * E. Optical Press
 * Localized touch-driven illumination without sweeping decorative bands.
 */
export function OpticalPress({
    children,
    onPress,
    disabled,
    style,
    accessibilityLabel,
    accessibilityRole = 'button',
    scaleTo = 0.975,
}: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    style?: StyleProp<ViewStyle>;
    accessibilityLabel?: string;
    accessibilityRole?: 'button' | 'link';
    scaleTo?: number;
}) {
    const { reducedMotion, effectMode, theme } = useTheme();
    const scale = useSharedValue(1);
    const glow = useSharedValue(0);

    const wrapStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }));

    const highlightStyle = useAnimatedStyle(() => ({
        opacity: glow.value,
    }));

    return (
        <Animated.View style={wrapStyle}>
            <Pressable
                accessibilityRole={accessibilityRole}
                accessibilityLabel={accessibilityLabel}
                disabled={disabled}
                onPress={onPress}
                onPressIn={() => {
                    if (!reducedMotion && !disabled) {
                        scale.value = withTiming(scaleTo, { duration: 85 });
                        if (effectMode !== 'performance') glow.value = withTiming(1, { duration: 85 });
                    }
                }}
                onPressOut={() => {
                    if (!reducedMotion) {
                        scale.value = withSpring(1, { damping: 24, stiffness: 320, mass: 0.8 });
                        glow.value = withTiming(0, { duration: 180 });
                    }
                }}
                style={style}
            >
                {children}
                {!reducedMotion && effectMode !== 'performance' && (
                    <Animated.View
                        pointerEvents="none"
                        style={[
                            styles.opticalHighlight,
                            { borderColor: theme.colors.rim },
                            highlightStyle,
                        ]}
                    />
                )}
            </Pressable>
        </Animated.View>
    );
}

/**
 * H. Chromatic Tide
 * Coordinated theme reveal originating from the selected theme control without remounting.
 */
export function ChromaticTide({
    transition,
}: {
    transition?: { id: number; previousBg: string; accent: string; origin?: { x: number; y: number } } | null;
}) {
    const { reducedMotion, effectMode } = useTheme();
    const { width, height } = useWindowDimensions();
    const [tide, setTide] = useState<{ color: string; rim: string; cx: number; cy: number } | null>(null);
    const scale = useSharedValue(0);
    const opacity = useSharedValue(0);
    const lastId = useRef(0);
    const maxRadius = Math.hypot(width, height) * 1.15;

    useEffect(() => {
        if (!transition || transition.id === lastId.current) return;
        lastId.current = transition.id;
        if (reducedMotion || effectMode === 'performance') return;

        const cx = transition.origin?.x ?? width * 0.5;
        const cy = transition.origin?.y ?? height * 0.45;
        setTide({ color: transition.previousBg, rim: transition.accent, cx, cy });
        scale.value = 0.06;
        opacity.value = 0.88;
        scale.value = withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) });
        opacity.value = withTiming(0, { duration: 380, easing: Easing.out(Easing.cubic) }, finished => {
            if (finished) runOnJS(setTide)(null);
        });
    }, [transition, reducedMotion, effectMode, width, height, scale, opacity]);

    const tideStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [{ scale: scale.value }],
    }));

    if (!tide) return null;

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                {
                    position: 'absolute',
                    left: tide.cx - maxRadius,
                    top: tide.cy - maxRadius,
                    width: maxRadius * 2,
                    height: maxRadius * 2,
                    borderRadius: maxRadius,
                    backgroundColor: tide.color,
                    borderWidth: 1.5,
                    borderColor: tide.rim,
                    zIndex: 90,
                },
                tideStyle,
            ]}
        />
    );
}

const styles = StyleSheet.create({
    ambientWrap: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        overflow: 'hidden',
    },
    opticalHighlight: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: 9,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        backgroundColor: 'rgba(255,255,255,0.04)',
    },
});
