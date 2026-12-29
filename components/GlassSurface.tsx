import React from 'react';
import { Platform, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { NativeGlass } from './NativeGlass';
import { OpticalLightSweep } from './ObsidianEffects';

export function GlassSurface({
    style,
    children,
    sweep = false,
    ...props
}: ViewProps & { sweep?: boolean }) {
    const { theme, effectMode, reducedTransparency } = useTheme();
    const solid = effectMode === 'performance' || reducedTransparency;
    const enhanced = effectMode === 'enhanced';

    const webBackdrop: ViewStyle | undefined =
        Platform.OS === 'web' && !solid
            ? ({
                backdropFilter: enhanced ? 'blur(26px) saturate(165%)' : 'blur(18px) saturate(145%)',
                WebkitBackdropFilter: enhanced ? 'blur(26px) saturate(165%)' : 'blur(18px) saturate(145%)',
            } as unknown as ViewStyle)
            : undefined;

    const surfaceBg = solid
        ? theme.colors.card
        : theme.dark
            ? (enhanced ? 'rgba(20, 22, 29, 0.70)' : 'rgba(18, 20, 26, 0.84)')
            : (enhanced ? 'rgba(244, 242, 237, 0.74)' : 'rgba(244, 242, 237, 0.88)');

    return (
        <View
            {...props}
            style={[
                styles.surface,
                {
                    backgroundColor: surfaceBg,
                    borderColor: solid ? theme.colors.border : theme.colors.rim,
                },
                webBackdrop,
                style,
            ]}
        >
            {!solid && <NativeGlass enhanced={enhanced} dark={theme.dark} tint={theme.colors.card} />}
            {!solid && <View pointerEvents="none" style={[styles.specularRim, { backgroundColor: theme.colors.rim }]} />}
            {sweep && !solid && <OpticalLightSweep opacityScale={0.85} />}
            {children}
        </View>
    );
}

const styles = StyleSheet.create({
    surface: {
        borderRadius: 12,
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
    },
    specularRim: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: StyleSheet.hairlineWidth,
        opacity: 0.75,
    },
});
