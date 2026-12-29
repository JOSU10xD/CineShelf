import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../contexts/ThemeContext';
import { obsidian } from './ObsidianUI';

export interface Insight {
  id: string;
  category: string;
  title?: string;
  body: string;
}

interface CinemaLoadingInsightsProps {
  insights?: Insight[];
}

const DEFAULT_INSIGHTS: Insight[] = [
  { id: '1', category: 'Almost Cast', body: 'Al Pacino was offered the role of Han Solo in Star Wars, but turned it down because he did not understand the script.' },
  { id: '2', category: 'Critic Note', body: 'Citizen Kane did not win Best Picture in 1941. It was booed at the Oscars and lost to How Green Was My Valley.' },
  { id: '3', category: 'Movie Myth', body: 'The famous line "Play it again, Sam" is never actually spoken in Casablanca. Ilsa says, "Play it once, Sam."' },
  { id: '4', category: 'Film Wisdom', body: 'Cinema is a matter of what is in the frame and what is out. — Martin Scorsese' },
  { id: '5', category: 'Cinema Note', body: 'The green digital code in The Matrix is actually made of sushi recipes scanned from a Japanese cookbook.' },
  { id: '6', category: 'Almost Cast', body: 'John Travolta was the first choice to play Forrest Gump, a decision he later admitted was a mistake to decline.' },
  { id: '7', category: 'Film Wisdom', body: 'If it can be written, or thought, it can be filmed. — Stanley Kubrick' },
  { id: '8', category: 'Movie Myth', body: 'The blood in the famous Psycho shower scene was actually Bosco Chocolate Syrup.' },
];

export default function CinemaLoadingInsights({ insights = DEFAULT_INSIGHTS }: CinemaLoadingInsightsProps) {
  const { theme, reducedMotion } = useTheme();
  const { colors } = theme;
  const data = insights.length > 0 ? insights : DEFAULT_INSIGHTS;

  const [currentIndex, setCurrentIndex] = useState(() => Math.floor(Math.random() * data.length));
  const indexRef = useRef(currentIndex);
  indexRef.current = currentIndex;

  const opacity = useSharedValue(1);
  const translateY = useSharedValue(0);

  const getNextIndex = useCallback(() => {
    if (data.length <= 1) return 0;
    let nextIndex = Math.floor(Math.random() * data.length);
    while (nextIndex === indexRef.current) nextIndex = Math.floor(Math.random() * data.length);
    return nextIndex;
  }, [data.length]);

  const rotateInsight = useCallback(() => {
    if (reducedMotion) {
      setCurrentIndex(getNextIndex());
      return;
    }
    opacity.value = withTiming(0, { duration: 280 });
    translateY.value = withTiming(-10, { duration: 280 }, finished => {
      if (finished) {
        const nextIndex = getNextIndex();
        runOnJS(setCurrentIndex)(nextIndex);
        translateY.value = 10;
        opacity.value = withTiming(1, { duration: 320 });
        translateY.value = withTiming(0, { duration: 320 });
      }
    });
  }, [getNextIndex, opacity, translateY, reducedMotion]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (!interval) interval = setInterval(rotateInsight, 4200);
    };
    const stop = () => {
      if (interval) {
        clearInterval(interval);
        interval = undefined;
      }
    };
    if (Platform.OS === 'web' || AppState.currentState === 'active') start();
    const sub = AppState.addEventListener?.('change', state => {
      if (state === 'active') start();
      else stop();
    });
    return () => {
      stop();
      sub?.remove?.();
    };
  }, [rotateInsight]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  const activeInsight = data[currentIndex];
  if (!activeInsight) return null;

  return (
    <View style={[styles.cardContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View pointerEvents="none" style={[styles.topRim, { backgroundColor: colors.rim }]} />
      <Animated.View style={[styles.card, animatedStyle]}>
        <Text style={[styles.categoryLabel, { color: colors.secondary }]}>
          {activeInsight.category.toUpperCase()}
        </Text>
        <Text style={[styles.bodyText, { color: colors.text }]} numberOfLines={4}>
          {activeInsight.body}
        </Text>
        <Text style={[styles.footerText, { color: colors.secondary }]}>
          Curating your collection…
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    width: '100%',
    maxWidth: 420,
    minHeight: 144,
    borderRadius: obsidian.radiusLg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    opacity: 0.65,
  },
  card: {
    width: '100%',
    alignItems: 'center',
  },
  categoryLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 1.4,
    marginBottom: 10,
    textAlign: 'center',
  },
  bodyText: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 12,
  },
  footerText: {
    fontSize: 11.5,
    textAlign: 'center',
    opacity: 0.75,
  },
});
