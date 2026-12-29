import { useLocalSearchParams, useRouter } from 'expo-router';
import { MovieDetailsScreen } from './MovieDetailsScreen';
import { isMediaId, isMediaType } from '../services/mediaIdentity';

export function TitleRoute() {
    const { id, type } = useLocalSearchParams();
    const router = useRouter();
    const requestedType = type ?? 'movie';
    return <MovieDetailsScreen key={`${requestedType}:${id}`}
        movieId={isMediaId(id) ? id : ''} mediaType={isMediaType(requestedType) ? requestedType : ''}
        onBack={() => router.canGoBack() ? router.back() : router.replace('/discover')} />;
}
