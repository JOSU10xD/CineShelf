import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StatusBar } from 'react-native';
import { updateLocalRecord } from '../services/localRecord';

export type ThemeKey = 'theme1' | 'theme2' | 'theme3' | 'theme4';

export interface Theme {
    key: ThemeKey;
    colors: {
        background: string;
        text: string;
        primary: string;
        secondary: string;
        card: string;
        elevated: string;
        border: string;
        rim: string;
        notification: string;
        tabBar: string;
        tabBarActive: string;
        tabBarInactive: string;
        headerBackground: string;
        headerText: string;
        error: string;
        selection: string;
        onPrimary: string;
        accentWarm: string;
    };
    dark: boolean;
}

function palette(
    key: ThemeKey,
    dark: boolean,
    background: string,
    card: string,
    elevated: string,
    text: string,
    secondary: string,
    primary: string,
    selection: string,
    border: string,
    rim: string,
    onPrimary: string,
    accentWarm: string,
): Theme {
    return {
        key,
        dark,
        colors: {
            background,
            card,
            elevated,
            text,
            secondary,
            primary,
            selection,
            border,
            rim,
            onPrimary,
            accentWarm,
            notification: primary,
            tabBar: card,
            tabBarActive: primary,
            tabBarInactive: secondary,
            headerBackground: background,
            headerText: text,
            error: dark ? '#F29B9B' : '#A62B3A',
        },
    };
}

export const themes: Record<ThemeKey, Theme> = {
    theme2: palette(
        'theme2',
        true,
        '#08090C',
        '#12141A',
        '#1A1D25',
        '#F5F6F8',
        '#9499A6',
        '#F0F2F7',
        'rgba(255, 255, 255, 0.11)',
        'rgba(255, 255, 255, 0.09)',
        'rgba(255, 255, 255, 0.18)',
        '#08090C',
        '#D8B884',
    ),
    theme1: palette(
        'theme1',
        true,
        '#0E0D0C',
        '#171513',
        '#211E1B',
        '#F2EDE4',
        '#A69E92',
        '#E6C79C',
        'rgba(230, 199, 156, 0.16)',
        'rgba(242, 237, 228, 0.10)',
        'rgba(242, 237, 228, 0.20)',
        '#12100E',
        '#D4623C',
    ),
    theme3: palette(
        'theme3',
        true,
        '#030406',
        '#101319',
        '#181D26',
        '#FFFFFF',
        '#D1D6E0',
        '#FFFFFF',
        'rgba(255, 255, 255, 0.18)',
        'rgba(255, 255, 255, 0.28)',
        'rgba(255, 255, 255, 0.38)',
        '#030406',
        '#FFD479',
    ),
    theme4: palette(
        'theme4',
        false,
        '#F4F2ED',
        '#E8E5DE',
        '#DDD9D0',
        '#141518',
        '#5B5E66',
        '#181A20',
        'rgba(20, 21, 24, 0.10)',
        'rgba(20, 21, 24, 0.12)',
        'rgba(255, 255, 255, 0.72)',
        '#F7F6F2',
        '#9E6B30',
    ),
};

export type EffectMode = 'balanced' | 'enhanced' | 'performance';
/** Preserved alias for compatibility; `'adaptive'` normalizes to `'balanced'`. */
export type GlassMode = EffectMode | 'adaptive';

export interface ThemeOrigin {
    x: number;
    y: number;
}

export interface ThemeTransition {
    id: number;
    previousBg: string;
    nextBg: string;
    accent: string;
    origin?: ThemeOrigin;
}

interface Appearance {
    theme: ThemeKey;
    glassMode: GlassMode;
    reduceMotion: boolean;
}
const defaults: Appearance = { theme: 'theme2', glassMode: 'balanced', reduceMotion: false };

function normalizeEffectMode(mode?: GlassMode): EffectMode {
    if (mode === 'enhanced' || mode === 'performance') return mode;
    return 'balanced';
}

interface ThemeContextType {
    theme: Theme;
    effectMode: EffectMode;
    glassMode: EffectMode;
    reduceMotion: boolean;
    reducedMotion: boolean;
    reducedTransparency: boolean;
    themeTransition: ThemeTransition | null;
    introReplayCount: number;
    replayIntro: () => void;
    setTheme: (key: ThemeKey, origin?: ThemeOrigin) => Promise<void>;
    updateAppearance: (changes: Partial<Appearance>) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const updateRecord = (apply: (saved: Appearance) => Appearance) =>
    updateLocalRecord('@cineshelf/v1/appearance', async () => {
        const legacy = await AsyncStorage.getItem('@cineshelf_theme');
        return { ...defaults, theme: legacy && Object.hasOwn(themes, legacy) ? (legacy as ThemeKey) : defaults.theme };
    }, apply);

export const useTheme = () => {
    const value = useContext(ThemeContext);
    if (!value) throw new Error('ThemeProvider is missing');
    return value;
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [appearance, setAppearance] = useState<Appearance>(defaults);
    const [systemMotion, setSystemMotion] = useState(false);
    const [reducedTransparency, setReducedTransparency] = useState(false);
    const [themeTransition, setThemeTransition] = useState<ThemeTransition | null>(null);
    const [introReplayCount, setIntroReplayCount] = useState(0);
    const transitionId = useRef(0);
    const currentThemeRef = useRef<ThemeKey>(defaults.theme);

    useEffect(() => {
        currentThemeRef.current = appearance.theme;
    }, [appearance.theme]);

    useEffect(() => {
        let active = true;
        void updateRecord(saved => saved).then(saved => {
            if (active) setAppearance({ ...saved, glassMode: normalizeEffectMode(saved.glassMode) });
        }, () => {});
        if (Platform.OS === 'web') {
            const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
            const transparency = window.matchMedia?.('(prefers-reduced-transparency: reduce)');
            const read = () => {
                setSystemMotion(!!motion?.matches);
                setReducedTransparency(!!transparency?.matches);
            };
            read();
            motion?.addEventListener?.('change', read);
            transparency?.addEventListener?.('change', read);
            return () => {
                active = false;
                motion?.removeEventListener?.('change', read);
                transparency?.removeEventListener?.('change', read);
            };
        }
        void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setSystemMotion(value); }, () => {});
        const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemMotion);
        const transparency = Platform.OS === 'ios'
            ? AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReducedTransparency)
            : undefined;
        if (Platform.OS === 'ios') {
            void AccessibilityInfo.isReduceTransparencyEnabled().then(value => { if (active) setReducedTransparency(value); }, () => {});
        } else {
            setReducedTransparency(false);
        }
        return () => { active = false; motion.remove(); transparency?.remove(); };
    }, []);

    const updateAppearance = useCallback(async (changes: Partial<Appearance>) => {
        const normalizedChanges: Partial<Appearance> = changes.glassMode !== undefined
            ? { ...changes, glassMode: normalizeEffectMode(changes.glassMode) }
            : changes;
        const saved = await updateRecord(current => ({ ...current, ...normalizedChanges }));
        setAppearance({ ...saved, glassMode: normalizeEffectMode(saved.glassMode) });
    }, []);

    const setTheme = useCallback(async (key: ThemeKey, origin?: ThemeOrigin) => {
        const prev = themes[currentThemeRef.current] ?? themes.theme2;
        const next = themes[key] ?? themes.theme2;
        if (prev.key !== next.key) {
            setThemeTransition({
                id: ++transitionId.current,
                previousBg: prev.colors.background,
                nextBg: next.colors.background,
                accent: next.colors.rim,
                origin,
            });
        }
        await updateAppearance({ theme: key });
    }, [updateAppearance]);

    const replayIntro = useCallback(() => {
        setIntroReplayCount(c => c + 1);
    }, []);

    const theme = themes[appearance.theme] ?? themes.theme2;
    const effectMode = normalizeEffectMode(appearance.glassMode);

    const value = useMemo(() => ({
        theme,
        effectMode,
        glassMode: effectMode,
        reduceMotion: appearance.reduceMotion,
        reducedMotion: appearance.reduceMotion || systemMotion,
        reducedTransparency,
        themeTransition,
        introReplayCount,
        replayIntro,
        setTheme,
        updateAppearance,
    }), [theme, effectMode, appearance.reduceMotion, systemMotion, reducedTransparency, themeTransition, introReplayCount, replayIntro, setTheme, updateAppearance]);

    return (
        <ThemeContext.Provider value={value}>
            <StatusBar barStyle={theme.dark ? 'light-content' : 'dark-content'} />
            {children}
        </ThemeContext.Provider>
    );
}
