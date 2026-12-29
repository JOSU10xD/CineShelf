import { Redirect, useLocalSearchParams } from 'expo-router';
import { isMediaId, isMediaType } from '../../services/mediaIdentity';

export default function LegacyTitleLink() {
    const { id, type } = useLocalSearchParams();
    const media = type ?? 'movie';
    if (!isMediaId(id) || !isMediaType(media)) return <Redirect href="/discover" />;
    return <Redirect href={{ pathname: '/discover/title/[id]', params: { id, type: media } }} />;
}
