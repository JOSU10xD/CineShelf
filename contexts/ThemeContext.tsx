import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
        border: string;
        notification: string;
        tabBar: string;
        tabBarActive: string;
        tabBarInactive: string;
        headerBackground: string;
        headerText: string;
        error: string;
    };
    dark: boolean;
}

export const themes: Record<ThemeKey, Theme> = {
    theme1: {
        key: 'theme1',
        dark: true,
        colors: {
            background: '#102542',
            text: '#FFFFFF',
            primary: '#F87060',
            secondary: '#CD533B',
            card: '#1A3A63',
            border: '#2A4A73',
            notification: '#F87060',
            tabBar: '#0A192F',
            tabBarActive: '#F87060',
            tabBarInactive: '#8892B0',
            headerBackground: '#0A192F',
            headerText: '#F87060',
            error: '#FF4444',
        },
    },
    theme2: {
        key: 'theme2',
        dark: true,
        colors: {
            background: '#0A0A0A',
            text: '#FFFFFF',
            primary: '#00D4FF',
            secondary: '#0088AA',
            card: '#1A1A1A',
            border: '#333333',
            notification: '#00D4FF',
            tabBar: '#050505',
            tabBarActive: '#00D4FF',
            tabBarInactive: '#666666',
            headerBackground: '#050505',
            headerText: '#00D4FF',
            error: '#FF4444',
        },
    },
    theme3: {
        key: 'theme3',
        dark: true,
        colors: {
            background: '#1F1C2C',
            text: '#FFFFFF',
            primary: '#928DAB',
            secondary: '#6A6580',
            card: '#2D293F',
            border: '#3E3955',
            notification: '#928DAB',
            tabBar: '#161420',
            tabBarActive: '#928DAB',
            tabBarInactive: '#555068',
            headerBackground: '#161420',
            headerText: '#928DAB',
            error: '#FF4444',
        },
    },
    theme4: {
        key: 'theme4',
        dark: false,
        colors: {
            background: '#FCE4D8',
            text: '#2D2D2D',
            primary: '#F75590',
            secondary: '#D1346B',
            card: '#FFF0E8',
            border: '#E8C4B0',
            notification: '#F75590',
            tabBar: '#FFF8F5',
            tabBarActive: '#F75590',
            tabBarInactive: '#9E8B85',
            headerBackground: '#FFF8F5',
            headerText: '#F75590',
            error: '#FF4444',
        },
    },
};

export type GlassMode = 'adaptive' | 'enhanced' | 'performance';

interface Appearance {
    theme: ThemeKey;
    glassMode: GlassMode;
    reduceMotion: boolean;
}
const defaults: Appearance = { theme: 'theme2', glassMode: 'adaptive', reduceMotion: false };

interface ThemeContextType {
    theme: Theme;
    glassMode: GlassMode;
    reduceMotion: boolean;
    reducedMotion: boolean;
    reducedTransparency: boolean;
    setTheme: (key: ThemeKey) => Promise<void>;
    updateAppearance: (changes: Partial<Appearance>) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const updateRecord = (apply: (saved: Appearance) => Appearance) =>
    updateLocalRecord('@cineshelf/v1/appearance', async () => {
        const legacy = await AsyncStorage.getItem('@cineshelf_theme');
        return { ...defaults, theme: legacy && Object.hasOwn(themes, legacy) ? legacy as ThemeKey : defaults.theme };
    }, apply);

export const useTheme = () => {
    const value = useContext(ThemeContext);
    if (!value) throw new Error('ThemeProvider is missing');
    return value;
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [appearance, setAppearance] = useState(defaults);
    const [systemMotion, setSystemMotion] = useState(false);
    const [reducedTransparency, setReducedTransparency] = useState(true);
    useEffect(() => {
        let active = true;
        void updateRecord(saved => saved).then(saved => { if (active) setAppearance(saved); }, () => {});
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
            ? AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReducedTransparency) : undefined;
        if (Platform.OS === 'ios') {
            void AccessibilityInfo.isReduceTransparencyEnabled().then(value => { if (active) setReducedTransparency(value); }, () => {});
        } else setReducedTransparency(false);
        return () => { active = false; motion.remove(); transparency?.remove(); };
    }, []);

    const updateAppearance = useCallback(async (changes: Partial<Appearance>) => {
        const saved = await updateRecord(current => ({ ...current, ...changes }));
        setAppearance(saved);
    }, []);
    const setTheme = useCallback((key: ThemeKey) => updateAppearance({ theme: key }), [updateAppearance]);
    const theme = themes[appearance.theme] ?? themes.theme2;
    const value = useMemo(() => ({
        theme, glassMode: appearance.glassMode, reduceMotion: appearance.reduceMotion,
        reducedMotion: appearance.reduceMotion || systemMotion,
        reducedTransparency, setTheme, updateAppearance,
    }), [theme, appearance, systemMotion, reducedTransparency, setTheme, updateAppearance]);

    return (
        <ThemeContext.Provider value={value}>
            <StatusBar barStyle={theme.dark ? 'light-content' : 'dark-content'} />
            {children}
        </ThemeContext.Provider>
    );
}
