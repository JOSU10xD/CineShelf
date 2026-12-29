import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../contexts/ThemeContext';

let coldLaunchPlayed = false;

export function shouldPlayColdLaunch(alreadyPlayed: boolean, isReplay: boolean) {
    return !alreadyPlayed || isReplay;
}

/**
 * Signature Curated Spine Shelf cold-start studio intro (~1350ms).
 * - 0–250ms: Subtle projector-light horizon reveals.
 * - 200–650ms: Three archive spines emerge into position.
 * - 500–850ms: Tilted spine settles to -9deg and optical highlight sweeps across the mark.
 * - 750–1050ms: CineShelf wordmark resolves cleanly.
 * - 1050–1180ms: Brief hold on completed identity.
 * - 1180–1350ms: Seamless dissolve into live Discover underneath.
 */
export function PrismLaunch() {
    const { theme, reducedMotion, introReplayCount } = useTheme();
    const { colors } = theme;
    const [visible, setVisible] = useState(() => !coldLaunchPlayed);
    const mounted = useRef(true);
    const lastReplay = useRef(0);

    const shelfScale = useSharedValue(0);
    const leftSpine = useSharedValue(0);
    const rightSpine = useSharedValue(0);
    const centerSpine = useSharedValue(0);
    const centerTilt = useSharedValue(0);
    const sweepProgress = useSharedValue(-1);
    const wordOpacity = useSharedValue(0);
    const screenOpacity = useSharedValue(1);

    useEffect(() => {
        mounted.current = true;
        const isExplicitReplay = introReplayCount > lastReplay.current;
        lastReplay.current = introReplayCount;

        if (!shouldPlayColdLaunch(coldLaunchPlayed, isExplicitReplay)) {
            setVisible(false);
            return;
        }
        coldLaunchPlayed = true;
        setVisible(true);

        let active = true;
        const finish = () => {
            if (active && mounted.current) setVisible(false);
        };

        const checkReduceMotion = Platform.OS === 'web'
            ? Promise.resolve(!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
            : AccessibilityInfo.isReduceMotionEnabled().catch(() => false);

        void checkReduceMotion.then(systemReduced => {
            if (!active) return;

            if (systemReduced || reducedMotion) {
                shelfScale.value = 1;
                leftSpine.value = 1;
                rightSpine.value = 1;
                centerSpine.value = 1;
                centerTilt.value = -9;
                sweepProgress.value = 1.2;
                wordOpacity.value = 1;
                screenOpacity.value = 1;
                screenOpacity.value = withDelay(110, withTiming(0, { duration: 120 }, finished => {
                    if (finished) runOnJS(finish)();
                }));
                return;
            }

            shelfScale.value = 0;
            leftSpine.value = 0;
            rightSpine.value = 0;
            centerSpine.value = 0;
            centerTilt.value = 0;
            sweepProgress.value = -1;
            wordOpacity.value = 0;
            screenOpacity.value = 1;

            // 0–250ms: Subtle projector-light horizon reveals
            shelfScale.value = withTiming(1, { duration: 250, easing: Easing.out(Easing.cubic) });

            // 200–650ms: Three archive spines emerge smoothly into position
            leftSpine.value = withDelay(200, withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) }));
            rightSpine.value = withDelay(260, withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) }));
            centerSpine.value = withDelay(310, withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) }));

            // 500–850ms: Center spine settles to -9deg & optical highlight sweeps across
            centerTilt.value = withDelay(500, withSpring(-9, { damping: 18, stiffness: 240, mass: 0.9 }));
            sweepProgress.value = withDelay(520, withTiming(1.25, { duration: 340, easing: Easing.inOut(Easing.cubic) }));

            // 750–1050ms: CineShelf wordmark resolves naturally
            wordOpacity.value = withDelay(750, withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) }));

            // 1050–1180ms hold -> 1180–1360ms seamless dissolve into app
            screenOpacity.value = withDelay(1180, withTiming(0, { duration: 180, easing: Easing.out(Easing.quad) }, finished => {
                if (finished) runOnJS(finish)();
            }));
        });

        const sub = AppState.addEventListener?.('change', state => {
            if (state === 'background') coldLaunchPlayed = true;
        });

        return () => {
            active = false;
            mounted.current = false;
            cancelAnimation(shelfScale);
            cancelAnimation(leftSpine);
            cancelAnimation(rightSpine);
            cancelAnimation(centerSpine);
            cancelAnimation(centerTilt);
            cancelAnimation(sweepProgress);
            cancelAnimation(wordOpacity);
            cancelAnimation(screenOpacity);
            sub?.remove?.();
        };
    }, [introReplayCount, reducedMotion, shelfScale, leftSpine, rightSpine, centerSpine, centerTilt, sweepProgress, wordOpacity, screenOpacity]);

    const screenStyle = useAnimatedStyle(() => ({
        opacity: screenOpacity.value,
    }));

    const shelfStyle = useAnimatedStyle(() => ({
        opacity: Math.min(1, shelfScale.value * 1.5),
        transform: [{ scaleX: shelfScale.value }],
    }));

    const leftStyle = useAnimatedStyle(() => ({
        opacity: leftSpine.value,
        transform: [{ translateY: (1 - leftSpine.value) * 18 }],
    }));

    const centerStyle = useAnimatedStyle(() => ({
        opacity: centerSpine.value,
        transform: [
            { translateY: (1 - centerSpine.value) * 20 },
            { rotate: `${centerTilt.value}deg` },
        ],
    }));

    const rightStyle = useAnimatedStyle(() => ({
        opacity: rightSpine.value,
        transform: [{ translateY: (1 - rightSpine.value) * 18 }],
    }));

    const sweepStyle = useAnimatedStyle(() => ({
        opacity: sweepProgress.value > -0.8 && sweepProgress.value < 1.15 ? 0.58 : 0,
        transform: [{ translateX: sweepProgress.value * 64 }, { rotate: '20deg' }],
    }));

    const wordStyle = useAnimatedStyle(() => ({
        opacity: wordOpacity.value,
        transform: [{ translateY: (1 - wordOpacity.value) * 7 }],
    }));

    if (!visible) return null;

    const spineBg = colors.primary;
    const cutout = colors.background;

    return (
        <Animated.View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.screen, { backgroundColor: colors.background }, screenStyle]}
            onLayout={() => {
                if (Platform.OS !== 'web') void SplashScreen.hideAsync().catch(() => {});
            }}
        >
            <View style={styles.stage}>
                <View style={styles.spinesFrame}>
                    <Animated.View style={[styles.spine, { backgroundColor: spineBg }, leftStyle]}>
                        <View style={[styles.notchTop, { backgroundColor: cutout }]} />
                        <View style={[styles.notchBottom, { backgroundColor: cutout }]} />
                    </Animated.View>

                    <Animated.View style={[styles.spine, styles.spineCenter, { backgroundColor: spineBg }, centerStyle]}>
                        <View style={[styles.notchTop, { backgroundColor: cutout }]} />
                        <View style={[styles.notchBottom, { backgroundColor: cutout }]} />
                    </Animated.View>

                    <Animated.View style={[styles.spine, { backgroundColor: spineBg }, rightStyle]}>
                        <View style={[styles.notchTop, { backgroundColor: cutout }]} />
                        <View style={[styles.notchBottom, { backgroundColor: cutout }]} />
                    </Animated.View>

                    <Animated.View pointerEvents="none" style={[styles.lightSweep, sweepStyle]} />
                </View>

                <Animated.View style={[styles.shelf, { backgroundColor: spineBg }, shelfStyle]} />
            </View>

            <Animated.View style={wordStyle}>
                <Text style={[styles.wordmark, { color: colors.text }]}>CineShelf</Text>
            </Animated.View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    screen: {
        ...StyleSheet.absoluteFillObject,
        zIndex: 100,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 18,
    },
    stage: {
        width: 96,
        height: 76,
        alignItems: 'center',
        justifyContent: 'flex-end',
        overflow: 'hidden',
    },
    spinesFrame: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'center',
        gap: 9,
        height: 60,
        width: 84,
        overflow: 'hidden',
    },
    spine: {
        width: 14,
        height: 54,
        borderRadius: 2.5,
        justifyContent: 'space-between',
        paddingVertical: 9,
        alignItems: 'center',
    },
    spineCenter: {
        height: 55,
    },
    notchTop: {
        width: 8,
        height: 2.5,
        borderRadius: 1,
        opacity: 0.9,
    },
    notchBottom: {
        width: 6,
        height: 2.5,
        borderRadius: 1,
        opacity: 0.75,
    },
    lightSweep: {
        position: 'absolute',
        top: -16,
        bottom: -16,
        width: 16,
        backgroundColor: 'rgba(255, 255, 255, 0.75)',
    },
    shelf: {
        width: 72,
        height: 3.5,
        borderRadius: 2,
        marginTop: 6,
    },
    wordmark: {
        fontSize: 32,
        lineHeight: 36,
        fontWeight: '700',
        letterSpacing: -0.9,
    },
});
