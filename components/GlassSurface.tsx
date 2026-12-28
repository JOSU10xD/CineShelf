import React from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { NativeGlass } from './NativeGlass';

export function GlassSurface({ style, children, ...props }: ViewProps) {
    const { theme, glassMode, reducedTransparency } = useTheme();
    const solid = glassMode === 'performance' || reducedTransparency;
    const enhanced = glassMode === 'enhanced';
    return (
        <View {...props} style={[styles.surface, {
            backgroundColor: solid ? theme.colors.card : theme.colors.card + (enhanced ? 'AA' : 'DD'),
            borderColor: solid ? theme.colors.border : theme.colors.text + (enhanced ? '35' : '20'),
        }, style]}>
            {!solid && <NativeGlass enhanced={enhanced} dark={theme.dark} tint={theme.colors.card} />}
            {children}
        </View>
    );
}

const styles = StyleSheet.create({
    surface: { borderRadius: 22, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
