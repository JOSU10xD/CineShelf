import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { memo, useEffect, useState } from 'react';
import { ImageStyle, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';

interface Props {
    source: { uri: string };
    style: StyleProp<ImageStyle | ViewStyle>;
    type?: 'poster' | 'cast' | 'backdrop';
}

export const ImageWithFallback = memo(function ImageWithFallback({ source, style, type = 'poster' }: Props) {
    const { theme, reducedMotion } = useTheme();
    const [failedUri, setFailedUri] = useState<string>();
    const uri = source.uri;
    useEffect(() => setFailedUri(undefined), [uri]);
    const showImage = !!uri && failedUri !== uri;
    return (
        <View style={[styles.frame, { backgroundColor: theme.colors.elevated }, style as StyleProp<ViewStyle>]}>
            {showImage ? (
                <Image
                    source={uri}
                    style={StyleSheet.absoluteFill}
                    cachePolicy="disk"
                    recyclingKey={uri}
                    contentFit="cover"
                    transition={reducedMotion ? 0 : 140}
                    onError={() => setFailedUri(uri)}
                />
            ) : (
                <Ionicons
                    name={type === 'cast' ? 'person-outline' : 'film-outline'}
                    size={type === 'cast' ? 20 : 30}
                    color={theme.colors.secondary}
                />
            )}
        </View>
    );
});

const styles = StyleSheet.create({
    frame: { overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
});
