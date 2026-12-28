import { Image } from 'expo-image';
import { AppState, Platform } from 'react-native';

const callbacks = new Set<{ wake: () => void; pause?: () => void }>();
let stop: (() => void) | undefined;

export function onAppActive(wake: () => void, pause?: () => void) {
    const entry = { wake, pause };
    callbacks.add(entry);
    if (!stop) {
        const online = () => callbacks.forEach(callback => callback.wake());
        const listener = AppState.addEventListener('change', state => {
            if (state === 'active') online();
            else callbacks.forEach(callback => callback.pause?.());
        });
        const memory = Platform.OS === 'ios' ? AppState.addEventListener('memoryWarning', () => {
            void Image.clearMemoryCache().catch(() => {});
        }) : undefined;
        if (Platform.OS === 'web') window.addEventListener('online', online);
        stop = () => {
            listener.remove();
            memory?.remove();
            if (Platform.OS === 'web') window.removeEventListener('online', online);
        };
    }
    return () => {
        callbacks.delete(entry);
        if (!callbacks.size) {
            stop?.();
            stop = undefined;
        }
    };
}
