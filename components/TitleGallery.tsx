import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    FlatList,
    Modal,
    NativeScrollEvent,
    NativeSyntheticEvent,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
    useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
    FadeIn,
    FadeOut,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { GlassSurface } from './GlassSurface';
import { ObsidianButton, obsidian } from './ObsidianUI';

export function clampGalleryIndex(start: number, total: number) {
    if (total <= 0) return 0;
    return Math.max(0, Math.min(total - 1, Math.trunc(start)));
}

export function nextGalleryIndex(current: number, step: number, total: number) {
    return clampGalleryIndex(current + step, total);
}

const GallerySlide = memo(function GallerySlide({
    uri,
    width,
    height,
    isCurrent,
    zoomRequest,
    reducedMotion,
    onZoomChange,
    onToggleControls,
    onDismiss,
}: {
    uri: string;
    width: number;
    height: number;
    isCurrent: boolean;
    zoomRequest: number;
    reducedMotion: boolean;
    onZoomChange: (zoomed: boolean) => void;
    onToggleControls: () => void;
    onDismiss: () => void;
}) {
    const [failed, setFailed] = useState(false);
    const scale = useSharedValue(1);
    const initialScale = useSharedValue(1);
    const tx = useSharedValue(0);
    const ty = useSharedValue(0);
    const offsetX = useSharedValue(0);
    const offsetY = useSharedValue(0);
    const dismissY = useSharedValue(0);
    const prevZoomReq = useRef(zoomRequest);

    // Reset zoom cleanly when navigating away from this slide
    useEffect(() => {
        if (!isCurrent) {
            scale.value = 1;
            tx.value = 0;
            ty.value = 0;
            dismissY.value = 0;
        }
    }, [isCurrent, scale, tx, ty, dismissY]);

    // Support accessible "Zoom" button toggle on the active slide
    useEffect(() => {
        if (!isCurrent || zoomRequest === prevZoomReq.current) return;
        prevZoomReq.current = zoomRequest;
        const nextScale = scale.value > 1.05 ? 1 : 2;
        scale.value = reducedMotion ? nextScale : withSpring(nextScale, obsidian.springSnappy);
        tx.value = 0;
        ty.value = 0;
        onZoomChange(nextScale > 1.05);
    }, [isCurrent, zoomRequest, reducedMotion, scale, tx, ty, onZoomChange]);

    const gesture = useMemo(() => {
        const pinch = Gesture.Pinch()
            .onStart(() => {
                initialScale.value = scale.value;
            })
            .onUpdate(event => {
                scale.value = Math.min(3, Math.max(1, initialScale.value * event.scale));
            })
            .onEnd(() => {
                if (scale.value <= 1.06) {
                    scale.value = reducedMotion ? 1 : withSpring(1, obsidian.springSnappy);
                    tx.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                    ty.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                    runOnJS(onZoomChange)(false);
                } else {
                    runOnJS(onZoomChange)(true);
                }
            });

        const doubleTap = Gesture.Tap()
            .numberOfTaps(2)
            .onEnd((_event, success) => {
                if (!success) return;
                const nextScale = scale.value > 1.05 ? 1 : 2;
                scale.value = reducedMotion ? nextScale : withSpring(nextScale, obsidian.springSnappy);
                tx.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                ty.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                runOnJS(onZoomChange)(nextScale > 1.05);
            });

        const singleTap = Gesture.Tap()
            .numberOfTaps(1)
            .onEnd((_event, success) => {
                if (success) runOnJS(onToggleControls)();
            });

        // Panning when zoomed; when unzoomed, only activate on vertical swipe-down to avoid stealing horizontal FlatList paging
        const panZoomed = Gesture.Pan()
            .minDistance(8)
            .maxPointers(1)
            .onStart(() => {
                offsetX.value = tx.value;
                offsetY.value = ty.value;
            })
            .onUpdate(event => {
                if (scale.value > 1.05) {
                    const limitX = (width * (scale.value - 1)) / 2;
                    const limitY = (Math.min(height, (width * 9) / 16) * (scale.value - 1)) / 2;
                    tx.value = Math.min(limitX, Math.max(-limitX, offsetX.value + event.translationX));
                    ty.value = Math.min(limitY, Math.max(-limitY, offsetY.value + event.translationY));
                }
            });

        const verticalDismiss = Gesture.Pan()
            .activeOffsetY(16)
            .failOffsetX([-18, 18])
            .maxPointers(1)
            .onUpdate(event => {
                if (scale.value <= 1.05) {
                    dismissY.value = Math.max(0, event.translationY);
                }
            })
            .onEnd(event => {
                if (scale.value > 1.05) return;
                if (event.translationY > 92 || event.velocityY > 620) {
                    runOnJS(onDismiss)();
                } else {
                    dismissY.value = reducedMotion ? 0 : withSpring(0, obsidian.springSnappy);
                }
            });

        return Gesture.Simultaneous(
            pinch,
            Gesture.Exclusive(doubleTap, singleTap),
            panZoomed,
            verticalDismiss,
        );
    }, [dismissY, height, initialScale, offsetX, offsetY, onDismiss, onToggleControls, onZoomChange, reducedMotion, scale, tx, ty, width]);

    const animatedStyle = useAnimatedStyle(() => {
        const dragOpacity = scale.value <= 1.05 ? Math.max(0.45, 1 - dismissY.value / 300) : 1;
        return {
            opacity: dragOpacity,
            transform: [
                { translateX: tx.value },
                { translateY: scale.value > 1.05 ? ty.value : dismissY.value },
                { scale: scale.value },
            ],
        };
    });

    const imageWidth = Math.max(1, width - 24);

    return (
        <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
            <GestureDetector gesture={gesture}>
                <Animated.View style={[{ width: imageWidth, height, justifyContent: 'center' }, animatedStyle]}>
                    {failed ? (
                        <View style={styles.unavailable}>
                            <Text style={styles.title}>Image unavailable</Text>
                        </View>
                    ) : (
                        <Image
                            source={uri}
                            cachePolicy="disk"
                            recyclingKey={uri}
                            contentFit="contain"
                            onError={() => setFailed(true)}
                            style={StyleSheet.absoluteFill}
                        />
                    )}
                </Animated.View>
            </GestureDetector>
        </View>
    );
});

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
    const safeStart = clampGalleryIndex(start, images.length);
    const [index, setIndex] = useState(safeStart);
    const [zoomed, setZoomed] = useState(false);
    const [controlsVisible, setControlsVisible] = useState(true);
    const [zoomRequest, setZoomRequest] = useState(0);
    const [stageHeight, setStageHeight] = useState(0);

    const listRef = useRef<FlatList<string>>(null);
    const { width } = useWindowDimensions();
    const { reducedMotion } = useTheme();

    const goTo = useCallback((nextIdx: number) => {
        const clamped = clampGalleryIndex(nextIdx, images.length);
        setZoomed(false);
        setIndex(clamped);
        listRef.current?.scrollToIndex({ index: clamped, animated: !reducedMotion });
    }, [images.length, reducedMotion]);

    useEffect(() => {
        if (Platform.OS !== 'web') return;
        const listener = (event: KeyboardEvent) => {
            if (event.key === 'Escape') close();
            else if (event.key === 'ArrowRight') goTo(index + 1);
            else if (event.key === 'ArrowLeft') goTo(index - 1);
        };
        window.addEventListener('keydown', listener);
        return () => window.removeEventListener('keydown', listener);
    }, [close, goTo, index]);

    const onMomentumEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (width <= 0) return;
        const page = clampGalleryIndex(Math.round(event.nativeEvent.contentOffset.x / width), images.length);
        setIndex(page);
        setZoomed(false);
    }, [width, images.length]);

    const toggleControls = useCallback(() => {
        setControlsVisible(v => !v);
    }, []);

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
                    {controlsVisible && (
                        <Animated.View
                            entering={reducedMotion ? undefined : FadeIn.duration(140)}
                            exiting={reducedMotion ? undefined : FadeOut.duration(120)}
                            style={styles.header}
                        >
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
                        </Animated.View>
                    )}

                    <View
                        style={styles.stage}
                        onLayout={e => {
                            const h = e.nativeEvent.layout.height;
                            if (h > 0 && Math.abs(h - stageHeight) > 1) setStageHeight(h);
                        }}
                    >
                        {stageHeight > 0 && (
                            <FlatList
                                ref={listRef}
                                style={{ flex: 1 }}
                                data={images}
                                horizontal
                                pagingEnabled
                                scrollEnabled={!zoomed}
                                initialScrollIndex={safeStart}
                                getItemLayout={(_data, idx) => ({ length: width, offset: width * idx, index: idx })}
                                keyExtractor={(uri, idx) => `${idx}:${uri}`}
                                showsHorizontalScrollIndicator={false}
                                windowSize={3}
                                initialNumToRender={1}
                                maxToRenderPerBatch={2}
                                onMomentumScrollEnd={onMomentumEnd}
                                onScrollToIndexFailed={({ index: target }) => {
                                    listRef.current?.scrollToOffset({ offset: target * width, animated: false });
                                }}
                                renderItem={({ item, index: itemIndex }) => (
                                    <GallerySlide
                                        uri={item}
                                        width={width}
                                        height={stageHeight}
                                        isCurrent={itemIndex === index}
                                        zoomRequest={itemIndex === index ? zoomRequest : 0}
                                        reducedMotion={reducedMotion}
                                        onZoomChange={setZoomed}
                                        onToggleControls={toggleControls}
                                        onDismiss={close}
                                    />
                                )}
                            />
                        )}
                    </View>

                    {controlsVisible && (
                        <Animated.View
                            entering={reducedMotion ? undefined : FadeIn.duration(140)}
                            exiting={reducedMotion ? undefined : FadeOut.duration(120)}
                            style={styles.footer}
                        >
                            <ObsidianButton label="Previous" icon="chevron-back" onPress={() => goTo(index - 1)} disabled={index === 0} />
                            <ObsidianButton
                                label={zoomed ? 'Reset' : 'Zoom'}
                                icon="search-outline"
                                onPress={() => setZoomRequest(r => r + 1)}
                            />
                            <ObsidianButton label="Next" icon="chevron-forward" onPress={() => goTo(index + 1)} disabled={index === images.length - 1} />
                        </Animated.View>
                    )}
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
        zIndex: 5,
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
        flex: 1,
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
        zIndex: 5,
    },
});
