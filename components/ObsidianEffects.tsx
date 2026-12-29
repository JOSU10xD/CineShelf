import React, { useEffect } from 'react';
import { AppState, Platform, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../contexts/ThemeContext';

/**
 * Diagonal optical light sweep for glass and hero surfaces.
 * - `performance` / `reducedMotion`: renders nothing.
 * - `balanced`: runs a subtle single sweep on mount/trigger.
 * - `enhanced`: also runs a quiet lifecycle-aware sweep every ~9s while active.
 */
export function OpticalLightSweep({
    active = true,
    triggerKey,
    opacityScale = 1,
}: {
    active?: boolean;
    triggerKey?: string | number;
    opacityScale?: number;
}) {
    const { theme, effectMode, reducedMotion } = useTheme();
    const progress = useSharedValue(-1);

    useEffect(() => {
        if (reducedMotion || effectMode === 'performance' || !active) {
            cancelAnimation(progress);
            progress.value = -1;
            return;
        }

        const runSingleSweep = () => {
            progress.value = -1;
            progress.value = withTiming(1.4, { duration: 850, easing: Easing.out(Easing.cubic) });
        };

        if (effectMode === 'balanced') {
            runSingleSweep();
            return () => cancelAnimation(progress);
        }

        // Enhanced mode: bounded lifecycle-aware ambient light sweep
        const startLoop = () => {
            progress.value = -1;
            progress.value = withRepeat(
                withSequence(
                    withTiming(1.4, { duration: 920, easing: Easing.inOut(Easing.cubic) }),
                    withDelay(7500, withTiming(-1, { duration: 0 })),
                ),
                -1,
                false,
            );
        };

        if (Platform.OS === 'web' || AppState.currentState === 'active') startLoop();
        const sub = AppState.addEventListener?.('change', state => {
            if (state === 'active') startLoop();
            else cancelAnimation(progress);
        });

        return () => {
            cancelAnimation(progress);
            sub?.remove?.();
        };
    }, [effectMode, reducedMotion, active, triggerKey, progress]);

    const sweepStyle = useAnimatedStyle(() => {
        const op = progress.value > -0.9 && progress.value < 1.35
            ? (1 - Math.abs(progress.value - 0.2) * 0.75) * 0.14 * opacityScale
            : 0;
        return {
            opacity: Math.max(0, op),
            transform: [
                { translateX: progress.value * 260 },
                { rotate: '22deg' },
            ],
        };
    });

    if (reducedMotion || effectMode === 'performance') return null;

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Animated.View
                style={[
                    styles.sweepBand,
                    { backgroundColor: theme.dark ? '#FFFFFF' : theme.colors.accentWarm },
                    sweepStyle,
                ]}
            />
        </View>
    );
}

/**
 * Artwork-inspired soft ambient glow behind hero sections and previews.
 * Lightweight single-layer radial/soft glow; omitted in Performance mode.
 */
export function AmbientBackdropGlow({
    tint,
    height = 240,
}: {
    tint?: string;
    height?: number;
}) {
    const { theme, effectMode, reducedMotion } = useTheme();
    const breathe = useSharedValue(0.16);

    useEffect(() => {
        if (reducedMotion || effectMode !== 'enhanced') {
            cancelAnimation(breathe);
            breathe.value = 0.16;
            return;
        }
        const start = () => {
            breathe.value = withRepeat(
                withSequence(
                    withTiming(0.24, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
                    withTiming(0.14, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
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
    }, [effectMode, reducedMotion, breathe]);

    const glowStyle = useAnimatedStyle(() => ({
        opacity: breathe.value,
    }));

    if (effectMode === 'performance') return null;

    const glowColor = tint || theme.colors.accentWarm;
    const webRadial: ViewStyle | undefined = Platform.OS === 'web'
        ? ({
            backgroundImage: `radial-gradient(ellipse 75% 65% at 50% 20%, ${glowColor}55 0%, transparent 72%)`,
        } as unknown as ViewStyle)
        : undefined;

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                styles.ambientGlow,
                { height },
                Platform.OS !== 'web' && { backgroundColor: glowColor },
                webRadial,
                glowStyle,
            ]}
        />
    );
}

const styles = StyleSheet.create({
    sweepBand: {
        position: 'absolute',
        top: -80,
        bottom: -80,
        width: 56,
        left: 0,
    },
    ambientGlow: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        borderRadius: 120,
    },
});
