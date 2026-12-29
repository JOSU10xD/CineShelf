import { TMDB_GENRES } from '../constants/genres';
import { MatchKind, ParsedConstraints } from './taste/types';
import { MediaType, TmdbMedia, tmdbService } from './tmdbService';

type Candidate = TmdbMedia & { media_type: MediaType; reason?: string; matchKind?: MatchKind };
const tvGenres: Record<string, number> = {
    action: 10759, adventure: 10759, animation: 16, comedy: 35, crime: 80, documentary: 99,
    drama: 18, family: 10751, kids: 10762, mystery: 9648, news: 10763, reality: 10764,
    'science fiction': 10765, fantasy: 10765, soap: 10766, talk: 10767, war: 10768, western: 37,
};
const movieGenres = Object.fromEntries(Object.entries(TMDB_GENRES).map(([genre, id]) => [genre.toLowerCase(), id]));
const movieGenreNames = Object.fromEntries(Object.entries(movieGenres).map(([genre, id]) => [id, genre]));
const moodGenres: Record<string, string[]> = {
    uplifting: ['comedy', 'family'], 'feel good': ['comedy', 'family'],
    intense: ['thriller', 'crime'], suspenseful: ['thriller', 'mystery'], scary: ['horror'],
    romantic: ['romance'], funny: ['comedy'], emotional: ['drama'], dark: ['crime', 'mystery'],
    sad: ['drama'], thoughtful: ['drama', 'documentary'], epic: ['adventure', 'fantasy'],
};

export const normalizeTitle = (value?: string) => (value ?? '').normalize('NFKC')
    .toLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim();
const key = (item: Candidate) => `${item.media_type}:${item.id}`;
const title = (item: TmdbMedia) => item.title || item.name;
const original = (item: TmdbMedia) => item.original_title || item.original_name;
const year = (item: TmdbMedia) => Number((item.release_date || item.first_air_date)?.slice(0, 4));
const dateField = (type: MediaType) => type === 'tv' ? 'first_air_date' : 'primary_release_date';

function eligible(item: TmdbMedia, constraints: ParsedConstraints) {
    return !item.adult && Number.isSafeInteger(item.id) && !!title(item) &&
        (!constraints.languages.length || constraints.languages.includes(item.original_language ?? '')) &&
        !(constraints.excludeTitles ?? []).some(excluded =>
            [title(item), original(item)].some(name => normalizeTitle(name) === normalizeTitle(excluded)));
}

export function verifiedTitleMatches(items: TmdbMedia[], requested: { title: string; year?: number }, constraints: ParsedConstraints) {
    const name = normalizeTitle(requested.title);
    return items.filter(item => eligible(item, constraints) &&
        [title(item), original(item)].some(value => normalizeTitle(value) === name) &&
        (requested.year === undefined || year(item) === requested.year));
}

function genreIds(constraints: ParsedConstraints, type: MediaType, excluded = false) {
    const map = type === 'tv' ? tvGenres : movieGenres;
    const names = excluded ? constraints.excludeGenres ?? [] : constraints.genres?.map(genre =>
        genre.id ? movieGenreNames[genre.id] ?? genre.name : genre.name) ?? [];
    return [...new Set(names.map(name => map[
        normalizeTitle(name).replace(/^(sci fi|scifi)$/, 'science fiction').replace(/^anime$/, 'animation')
    ]).filter(Boolean))];
}

function plotScore(item: Candidate, terms: string[]) {
    if (!terms.length) return 0;
    const overview = normalizeTitle(item.overview);
    const name = normalizeTitle(title(item));
    const words = [...new Set(terms.flatMap(term => term.split(' ')).filter(word => word.length >= 3))];
    let total = 0;
    for (const term of terms) {
        if (overview.includes(term)) total += 4;
        if (name.includes(term)) total += 3;
    }
    for (const word of words) {
        if (overview.includes(word)) total += 1.5;
        if (name.includes(word)) total += 1;
    }
    return total;
}

function ranked(items: Candidate[], constraints: ParsedConstraints, relaxed: boolean, shuffleOffset: number) {
    const terms = (constraints.keywords ?? []).map(normalizeTitle).filter(Boolean);
    const moods = (constraints.moods ?? []).flatMap(mood => moodGenres[normalizeTitle(mood)] ?? []);
    const isPlotIntent = constraints.intent === 'plot_identification' || constraints.exactMatchTitle?.basis === 'plot';
    const score = (item: Candidate) => {
        const map = item.media_type === 'tv' ? tvGenres : movieGenres;
        const semantic = plotScore(item, terms);
        const allowShuffle = shuffleOffset && (!isPlotIntent || semantic === 0);
        return semantic +
            moods.filter(mood => item.genre_ids?.includes(map[mood])).length * 1.2 +
            (item.vote_average ?? 0) * Math.min(1, Math.log10((item.vote_count ?? 0) + 1) / 3) +
            (allowShuffle ? ((item.id * 31 + shuffleOffset) % 997) / 997 : 0);
    };
    return [...new Map(items.filter(item => eligible(item, constraints) &&
        !genreIds(constraints, item.media_type, true).some(id => item.genre_ids?.includes(id)) &&
        (relaxed || !constraints.yearRange || (year(item) >= constraints.yearRange.from && year(item) <= constraints.yearRange.to))
    ).map(item => [key(item), item])).values()]
        .map(item => ({ item, score: score(item) }))
        .sort((a, b) => b.score - a.score || a.item.id - b.item.id)
        .map(entry => entry.item);
}

async function batches<T, R>(values: T[], work: (value: T) => Promise<R>) {
    const results: PromiseSettledResult<R>[] = [];
    for (let start = 0; start < values.length; start += 4) {
        results.push(...await Promise.allSettled(values.slice(start, start + 4).map(work)));
    }
    return results;
}

export async function generateRecommendations(
    constraints: ParsedConstraints, refresh: boolean, signal = AbortSignal.timeout(24_000), page = 1,
) {
    const types: MediaType[] = constraints.mediaType === 'both' ? ['movie', 'tv'] : [constraints.mediaType ?? 'movie'];
    const isPlotIntent = constraints.intent === 'plot_identification' || constraints.exactMatchTitle?.basis === 'plot';
    let notice = constraints.fallback
        ? (isPlotIntent
            ? 'AI plot identification is temporarily unavailable. Showing genre and keyword matches instead.'
            : 'These picks use available language, date and genre clues.')
        : undefined;
    let pool: Candidate[] = [];
    const core: Candidate[] = [];

    if (constraints.exactMatchTitle || constraints.suggestedTitles?.length) {
        const exact = constraints.exactMatchTitle;
        const suggestedSeeds = (constraints.suggestedTitles ?? []).filter(seed => types.includes(seed.type));
        const seeds = exact ? [exact, ...suggestedSeeds.filter(seed => normalizeTitle(seed.title) !== normalizeTitle(exact.title))] : suggestedSeeds;
        const matches = await batches(seeds, async seed => {
            const response = await tmdbService.search(seed.type, seed.title, signal);
            return verifiedTitleMatches(response.results, seed, constraints)
                .map(item => ({ ...item, media_type: seed.type }));
        });
        if (exact) {
            const result = matches[0];
            if (result.status === 'rejected') throw result.reason;
            if (result.value.length === 1) {
                const matchKind: MatchKind = exact.basis === 'plot' ? 'strongest_plot_match' : 'verified_title';
                core.push({
                    ...result.value[0],
                    reason: exact.basis === 'plot' ? 'Strongest plot match' : 'Title verified on TMDb',
                    matchKind,
                });
                if (exact.basis === 'plot') {
                    for (const extra of matches.slice(1)) {
                        if (extra.status === 'fulfilled' && extra.value.length >= 1) {
                            const alt = extra.value[0];
                            if (!core.some(entry => key(entry) === key(alt))) {
                                core.push({ ...alt, reason: 'Possible plot match', matchKind: 'possible_plot_match' });
                            }
                        }
                    }
                    notice = 'Matched from your plot description. Check the synopsis to confirm.';
                }
                if (!constraints.people?.length) {
                    try {
                        const related = await tmdbService.similar(exact.type, result.value[0].id, signal);
                        pool = related.results.map(item => ({
                            ...item, media_type: exact.type, reason: 'Related on TMDb', matchKind: 'related' as MatchKind,
                        }));
                    } catch { /* A verified title is still usable. */ }
                }
            } else if (result.value.length > 1) {
                const sorted = ranked(result.value, constraints, true, 0);
                for (const item of sorted.slice(0, 6)) {
                    core.push({
                        ...item,
                        reason: exact.basis === 'plot' ? 'Possible plot match' : 'Multiple titles share this name',
                        matchKind: 'possible_plot_match',
                    });
                }
                notice = 'Several titles share this name. Check the year and synopsis on each title.';
            } else {
                for (const extra of matches.slice(1)) {
                    if (extra.status === 'fulfilled' && extra.value.length >= 1) {
                        core.push({ ...extra.value[0], reason: 'Possible plot match', matchKind: 'possible_plot_match' });
                    }
                }
                if (!core.length) {
                    return {
                        items: [],
                        notice: 'No verified title matched. Try adding a release year or another clue.',
                        hasMore: false,
                        nextCursor: null,
                    };
                }
            }
        } else {
            const verifiedSeeds: Candidate[] = [];
            for (const result of matches) {
                if (result.status === 'fulfilled' && result.value.length >= 1) {
                    verifiedSeeds.push(result.value[0]);
                }
            }
            if (isPlotIntent && verifiedSeeds.length) {
                const terms = (constraints.keywords ?? []).map(normalizeTitle).filter(Boolean);
                const scored = ranked(verifiedSeeds, constraints, true, 0);
                scored.forEach((item, index) => {
                    const hasPlotOverlap = plotScore(item, terms) > 0;
                    const matchKind: MatchKind = index === 0 && (hasPlotOverlap || scored.length === 1)
                        ? 'strongest_plot_match'
                        : 'possible_plot_match';
                    core.push({
                        ...item,
                        reason: matchKind === 'strongest_plot_match' ? 'Strongest plot match' : 'Possible plot match',
                        matchKind,
                    });
                });
            } else {
                pool.push(...verifiedSeeds.map(item => ({ ...item, matchKind: 'related' as MatchKind })));
            }
        }
    }

    if (constraints.people?.length) {
        const people = await Promise.all(constraints.people.map(async person => {
            const response = await tmdbService.searchPeople(person.name, signal);
            const matches = response.results.filter(item => !item.adult && [item.name, item.original_name]
                .some(name => normalizeTitle(name) === normalizeTitle(person.name)));
            if (matches.length !== 1) return null;
            const credits = await tmdbService.credits(matches[0].id, signal);
            const verified = person.role === 'actor' ? credits.cast : credits.crew.filter(item => item.job === 'Director');
            return verified.filter((item): item is Candidate => !!item.media_type && types.includes(item.media_type));
        }));
        if (people.some(person => person === null)) {
            return { items: [], notice: 'A requested person could not be uniquely identified on TMDb.' };
        }
        const sets = people.slice(1).map(person => new Set(person!.map(key)));
        const credits = people[0]!.filter(item => sets.every(set => set.has(key(item))));
        const verified = new Set(credits.map(key));
        if (core.length && !verified.has(key(core[0]))) {
            return { items: [], notice: 'The title did not match all requested credits.' };
        }
        pool = credits.filter(item => {
            const genres = genreIds(constraints, item.media_type);
            return !genres.length || genres.some(id => item.genre_ids?.includes(id));
        }).map(item => ({ ...item, reason: 'Credits verified on TMDb', matchKind: 'related' as MatchKind }));
    } else if (!constraints.exactMatchTitle) {
        const languages = constraints.languages.length ? [...new Set(constraints.languages)] : [undefined];
        const inputs = types.flatMap(type => languages.map(language => ({ type, language })));
        const discover = (relaxed: boolean) => batches(inputs, async ({ type, language }) => {
            const genres = genreIds(constraints, type);
            const excluded = genreIds(constraints, type, true);
            const field = dateField(type);
            const options = {
                'vote_count.gte': 5,
                ...(genres.length && !relaxed ? { with_genres: genres.join('|') } : {}),
                ...(excluded.length ? { without_genres: excluded.join(',') } : {}),
                ...(language ? { with_original_language: language } : {}),
                ...(constraints.yearRange ? {
                    [`${field}.gte`]: `${constraints.yearRange.from}-01-01`,
                    [`${field}.lte`]: `${constraints.yearRange.to}-12-31`,
                } : {}),
            };
            const first = await tmdbService.discover(type, page > 1 ? { ...options, page } : options, signal);
            let items = first.results;
            if (page === 1 && refresh && first.total_pages > 1 && inputs.length <= 4) {
                const extraPage = 2 + Math.floor(Math.random() * (Math.min(first.total_pages, 5) - 1));
                try {
                    const more = await tmdbService.discover(type, { ...options, page: extraPage }, signal);
                    items = [...items, ...more.results];
                } catch { /* Keep the valid first page. */ }
            }
            return items.map(item => ({ ...item, media_type: type }));
        });
        const strict = await discover(false);
        const available = strict.flatMap(result => result.status === 'fulfilled' ? result.value : []);
        if (!available.length && strict.every(result => result.status === 'rejected') && !pool.length) {
            throw new Error('Discovery provider unavailable');
        }
        pool.push(...available);
        if (!ranked(pool, constraints, false, 0).length && constraints.genres?.length && !signal.aborted) {
            const extended = await discover(true);
            if (extended.some(result => result.status === 'fulfilled' && result.value.length)) {
                notice = 'No titles matched the genre filters. These picks keep your language and date filters.';
                pool.push(...extended.flatMap(result => result.status === 'fulfilled' ? result.value : []));
            }
        }
    }

    const ordered = ranked(pool, constraints, false, refresh ? Math.floor(Math.random() * 997) : 0)
        .filter(item => !core.some(match => key(match) === key(item)))
        .map(item => ({
            ...item,
            matchKind: item.matchKind ?? (constraints.exactMatchTitle || constraints.people?.length ? 'related' : 'discovery') as MatchKind,
        }));
    const groups = new Map<string, Candidate[]>();
    for (const item of ordered) {
        const group = `${item.media_type}:${item.original_language}`;
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group)!.push(item);
    }
    const pageSize = 20;
    const sliceOffset = constraints.people?.length && page > 1 ? (page - 1) * pageSize : 0;
    const diverse = [...(page === 1 ? core : [])];
    if (sliceOffset > 0) {
        for (const item of ordered.slice(sliceOffset, sliceOffset + pageSize)) {
            diverse.push(item);
        }
    } else {
        while (groups.size && diverse.length < pageSize) {
            for (const [group, items] of groups) {
                if (diverse.length >= pageSize) break;
                diverse.push(items.shift()!);
                if (!items.length) groups.delete(group);
            }
        }
    }
    const canPaginate = !constraints.exactMatchTitle && page < 5 && diverse.length >= 12 &&
        (!constraints.people?.length || ordered.length > page * pageSize);
    return {
        items: diverse.map(format),
        notice,
        hasMore: canPaginate,
        nextCursor: canPaginate ? page + 1 : null,
    };
}

function format(item: Candidate) {
    return {
        id: item.id,
        title: title(item),
        poster_path: item.poster_path ?? null,
        backdrop_path: item.backdrop_path ?? null,
        media_type: item.media_type,
        original_language: item.original_language ?? null,
        ...(item.reason ? { reason: item.reason } : {}),
        ...(item.matchKind ? { matchKind: item.matchKind } : {}),
    };
}
