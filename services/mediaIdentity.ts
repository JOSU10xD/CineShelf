export type MediaType = 'movie' | 'tv';

export function mediaKey(type: MediaType, id: string | number) {
    return `${type}:${id}`;
}

export function isMediaType(type: unknown): type is MediaType {
    return type === 'movie' || type === 'tv';
}
