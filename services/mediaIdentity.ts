export type MediaType = 'movie' | 'tv';

export function mediaKey(type: MediaType, id: string | number) {
    return `${type}:${id}`;
}

export function isMediaType(type: unknown): type is MediaType {
    return type === 'movie' || type === 'tv';
}

export function isMediaId(id: unknown): id is string {
    return typeof id === 'string' && /^[1-9]\d{0,11}$/.test(id);
}
