import { Stack } from 'expo-router';
import React from 'react';
import { useTheme } from '../../../contexts/ThemeContext';

export const unstable_settings = { initialRouteName: 'watchlist' };

export default function WatchlistStackLayout() {
  const { theme, reducedMotion } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
        animation: reducedMotion ? 'none' : 'slide_from_right',
        gestureEnabled: true,
        gestureDirection: 'horizontal',
      }}
    >
      <Stack.Screen name="watchlist" options={{ headerShown: false }} />
    </Stack>
  );
}
