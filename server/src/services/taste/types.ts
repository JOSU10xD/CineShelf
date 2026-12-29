import { z } from 'zod';

const label = z.string().trim().min(1).max(160);
const year = z.number().int().min(1870).max(2100);
const title = z.object({ title: label, type: z.enum(['movie', 'tv']), year: year.optional() });
export const tasteSchema = z.object({
    input: z.string().max(1600),
    languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(8),
    genres: z.array(z.object({ name: z.string().max(80), id: z.number().int().positive().optional(), confidence: z.number().min(0).max(1) })).max(12).optional(),
    yearRange: z.object({ from: year, to: year }).refine(range => range.from <= range.to).nullable().transform(value => value ?? undefined).optional(),
    moods: z.array(label).max(12).optional(),
    keywords: z.array(label).max(12).optional(),
    excludeTitles: z.array(label).max(12).optional(),
    excludeGenres: z.array(label).max(12).optional(),
    people: z.array(z.object({ name: label, role: z.enum(['actor', 'director']) })).max(3).optional(),
    confidence: z.number().min(0).max(1),
    explain: z.string().max(800),
    randomize: z.boolean().optional(),
    suggestedTitles: z.array(title).max(6).optional(),
    exactMatchTitle: title.extend({ basis: z.enum(['title', 'plot']).optional() }).nullable().optional(),
    mediaType: z.enum(['movie', 'tv', 'both']).optional(),
    fallback: z.boolean().optional(),
});

export type ParsedConstraints = z.infer<typeof tasteSchema>;

export interface TasteProvider {
    parseTaste(text: string): Promise<ParsedConstraints>;
}
