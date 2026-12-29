import { Stack } from 'expo-router';
import { useTheme } from '../../../contexts/ThemeContext';

export const unstable_settings = { initialRouteName: 'index' };
export default function YouLayout() {
    const { theme, reducedMotion } = useTheme();
    return <Stack screenOptions={{ headerShown: false, animation: reducedMotion ? 'none' : 'slide_from_right',
        contentStyle: { backgroundColor: theme.colors.background } }} />;
}
