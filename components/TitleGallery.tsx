import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { GlassSurface } from './GlassSurface';
import { ObsidianButton, obsidian } from './ObsidianUI';

export function TitleGallery({
    images,
    start,
    title,
    close,
}: {
    images: string[];
    start: number;
    title: string;
    close: () => void;
}) {
    const [index, setIndex] = useState(start);
    const [unavailable, setUnavailable] = useState<Record<string, boolean>>({});
    const { width, height } = useWindowDimensions();
    const imageWidth = Math.max(1, width - 32);
    const { reducedMotion } = useTheme();

    const scale = useSharedValue(1);
    const initialScale = useSharedValue(1);
    const x = useSharedValue(0);
    const y = useSharedValue(0);
    const offsetX = useSharedValue(0);
    const offsetY = useSharedValue(0);

    const change = useCallback((step: number) => {
        scale.value = 1;
        x.value = 0;
        y.value = 0;
        setIndex(current => Math.max(0, Math.min(images.length - 1, current + step)));
    }, [images.length, scale, x, y]);

    useEffect(() => {
        if (Platform.OS !== 'web') return;
        const listener = (event: KeyboardEvent) => {
            if (event.key === 'Escape') close();
            else if (event.key === 'ArrowRight') change(1);
            else if (event.key === 'ArrowLeft') change(-1);
        };
        window.addEventListener('keydown', listener);
        return () => window.removeEventListener('keydown', listener);
    }, [close, change]);

    const gesture = useMemo(() => {
        const pinch = Gesture.Pinch()
            .onStart(() => { initialScale.value = scale.value; })
            .onUpdate(event => {
                scale.value = Math.min(3, Math.max(1, initialScale.value * event.scale));
            })
            .onEnd(() => {
                if (scale.value <= 1.06) {
                    scale.value = reducedMotion ? 1 : withSpring(1, obsidian.springSnappy);
                    x.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                    y.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                }
            });

        const doubleTap = Gesture.Tap()
            .numberOfTaps(2)
            .onEnd((_event, success) => {
                if (!success) return;
                const nextScale = scale.value > 1.05 ? 1 : 2;
                scale.value = reducedMotion ? nextScale : withSpring(nextScale, obsidian.springSnappy);
                x.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                y.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
            });

        const pan = Gesture.Pan()
            .minDistance(10)
            .maxPointers(1)
            .onStart(() => {
                offsetX.value = x.value;
                offsetY.value = y.value;
            })
            .onUpdate(event => {
                if (scale.value > 1.05) {
                    const limitX = (imageWidth * (scale.value - 1)) / 2;
                    const limitY = (Math.min(height, (imageWidth * 9) / 16) * (scale.value - 1)) / 2;
                    x.value = Math.min(limitX, Math.max(-limitX, offsetX.value + event.translationX));
                    y.value = Math.min(limitY, Math.max(-limitY, offsetY.value + event.translationY));
                } else if (Math.abs(event.translationX) > Math.abs(event.translationY)) {
                    const edge = (index === 0 && event.translationX > 0) || (index === images.length - 1 && event.translationX < 0);
                    x.value = event.translationX * (edge ? 0.25 : 1);
                } else {
                    y.value = Math.max(0, event.translationY);
                }
            })
            .onEnd(event => {
                if (scale.value > 1.05) return;
                const duration = reducedMotion ? 0 : 180;
                if ((event.translationY > 90 || event.velocityY > 600) && Math.abs(event.translationX) < event.translationY + 40) {
                    runOnJS(close)();
                    return;
                }
                if (Math.abs(event.translationX) > 48 || Math.abs(event.velocityX) > 520) {
                    const step = event.translationX < 0 ? 1 : -1;
                    if (index + step >= 0 && index + step < images.length) {
                        x.value = withTiming(-step * width, { duration }, finished => {
                            if (finished) runOnJS(change)(step);
                        });
                        return;
                    }
                }
                x.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                y.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
            });

        return Gesture.Simultaneous(pinch, Gesture.Exclusive(doubleTap, pan));
    }, [change, close, height, imageWidth, images.length, index, initialScale, offsetX, offsetY, reducedMotion, scale, width, x, y]);

    const animated = useAnimatedStyle(() => {
        const dragOpacity = scale.value <= 1.05 ? Math.max(0.45, 1 - y.value / 320) : 1;
        return {
            opacity: dragOpacity,
            transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
        };
    });

    return (
        <Modal
            visible
            onRequestClose={close}
            animationType={reducedMotion ? 'none' : 'fade'}
            statusBarTranslucent
            supportedOrientations={['portrait', 'landscape']}
            presentationStyle="overFullScreen"
        >
            <GestureHandlerRootView style={styles.modal}>
                <SafeAreaView style={styles.safe} accessibilityViewIsModal>
                    <View style={styles.header}>
                        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close gallery">
                            <GlassSurface style={styles.closePill}>
                                <Ionicons name="close" size={18} color="#F5F6F8" />
                            </GlassSurface>
                        </Pressable>
                        <Text style={styles.title} numberOfLines={1}>
                            {title}
                        </Text>
                        <Text accessibilityLiveRegion="polite" style={styles.counter}>
                            {index + 1} / {images.length}
                        </Text>
                    </View>

                    <GestureDetector gesture={gesture}>
                        <View style={styles.stage} collapsable={false}>
                            <Animated.View style={[StyleSheet.absoluteFill, animated]} pointerEvents="none">
                                {images.slice(Math.max(0, index - 1), index + 2).map((uri, slot) => {
                                    const position = Math.max(0, index - 1) + slot - index;
                                    return unavailable[uri] ? (
                                        <View key={uri} style={[styles.unavailable, { left: position * width, width }]}>
                                            <Text style={styles.title}>Image unavailable</Text>
                                        </View>
                                    ) : (
                                        <Image
                                            key={uri}
                                            source={uri}
                                            cachePolicy="disk"
                                            contentFit="contain"
                                            onError={() => setUnavailable(current => ({ ...current, [uri]: true }))}
                                            style={{ position: 'absolute', top: 0, bottom: 0, width: imageWidth, left: position * width + 16 }}
                                        />
                                    );
                                })}
                            </Animated.View>
                        </View>
                    </GestureDetector>

                    <View style={styles.footer}>
                        <ObsidianButton label="Previous" icon="chevron-back" onPress={() => change(-1)} disabled={index === 0} />
                        <ObsidianButton
                            label="Zoom"
                            icon="search-outline"
                            onPress={() => {
                                const nextScale = scale.value > 1.05 ? 1 : 2;
                                scale.value = reducedMotion ? nextScale : withSpring(nextScale, obsidian.springSnappy);
                                x.value = 0;
                                y.value = 0;
                            }}
                        />
                        <ObsidianButton label="Next" icon="chevron-forward" onPress={() => change(1)} disabled={index === images.length - 1} />
                    </View>
                </SafeAreaView>
            </GestureHandlerRootView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    modal: { flex: 1, backgroundColor: '#050608' },
    safe: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
        gap: 12,
    },
    closePill: {
        width: 40,
        height: 40,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        flex: 1,
        color: '#F5F6F8',
        fontSize: 15,
        fontWeight: '600',
    },
    counter: {
        color: '#9499A6',
        fontSize: 12.5,
        fontVariant: ['tabular-nums'],
    },
    stage: { flex: 1, overflow: 'hidden' },
    unavailable: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    footer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 8,
    },
});
