import { z } from 'zod';
import { Request, Response } from 'express';
import { auth } from '../services/firebaseService';
import { classifierService } from '../services/classifier';
import { tmdbDiscoverService } from '../services/tmdbDiscover';

const body = z.object({
    title: z.string().max(160).optional(),
    overview: z.string().max(2000).optional(),
    release_date: z.string().max(32).optional(),
    user_text: z.string().max(1600).optional(),
    page: z.number().int().min(1).max(500).optional(),
    manual_genres: z.array(z.number().int().positive()).max(24).optional(),
    randomize: z.boolean().optional(),
});

export const classifyAndRecommend = async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split('Bearer ')[1];
        if (!token) {
            res.status(401).json({ error: 'Unauthorized', details: 'Token is required' });
            return;
        }

        try {
            await auth.verifyIdToken(token);
        } catch (e) {
            res.status(401).json({ error: 'Unauthorized', details: 'Invalid or expired token' });
            return;
        }

        const parsed = body.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Invalid discovery request' });
            return;
        }
        const { title, overview, release_date, user_text, page, manual_genres, randomize } = parsed.data;

        // 1. Classify
        const classification = await classifierService.classify({
            title,
            overview,
            release_date,
            user_text
        });

        // Merge AI-detected genres with manually selected genres
        let combinedGenreIds = classification.genre_ids;
        if (Array.isArray(manual_genres) && manual_genres.length > 0) {
            // Ensure distinct and valid numbers
            const manualIds = manual_genres.map(g => Number(g)).filter(n => !isNaN(n));
            combinedGenreIds = Array.from(new Set([...classification.genre_ids, ...manualIds]));
        }

        // 2. Discover
        const recommendations = await tmdbDiscoverService.discover({
            genre_ids: combinedGenreIds,
            period: classification.period,
            page,
            randomize
        });

        res.json({
            classification,
            recommendations
        });

    } catch (error) {

        res.status(500).json({ error: "Internal Server Error" });
    }
};
