import { StyleSheet } from 'react-native';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';

export function NativeGlass({ enhanced, dark, tint }: { enhanced: boolean; dark: boolean; tint: string }) {
    if (!isGlassEffectAPIAvailable() || !isLiquidGlassAvailable()) return null;
    return <GlassView
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        colorScheme={dark ? 'dark' : 'light'}
        glassEffectStyle={enhanced ? 'clear' : 'regular'}
        tintColor={tint + '55'}
    />;
}
