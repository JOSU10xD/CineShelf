import { tmdbService } from './tmdbService';

export const tmdbDiscoverService = {
    async discover({ genre_ids, period, page, randomize }: {
        genre_ids?: number[];
        period?: { start: string; end: string };
        page?: number;
        randomize?: boolean;
    }) {
        const filters = {
            with_genres: genre_ids?.join(','),
            'primary_release_date.gte': period?.start,
            'primary_release_date.lte': period?.end,
        };
        const first = await tmdbService.discover('movie', filters);
        const last = Math.min(first.total_pages, 500);
        const selected = randomize && last > 1
            ? 2 + Math.floor(Math.random() * (Math.min(last, 10) - 1))
            : Math.min(last, page ?? 1);
        return selected > 1 ? tmdbService.discover('movie', { ...filters, page: selected }) : first;
    },
};
