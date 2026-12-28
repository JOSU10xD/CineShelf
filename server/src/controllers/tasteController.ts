import { Request, Response } from 'express';
import { z } from 'zod';
import { checkModeration } from '../services/moderationService';
import { requestUser } from '../services/requestAuth';
import { OpenRouterAdapter } from '../services/taste/openRouterAdapter';

const provider = new OpenRouterAdapter();
const body = z.object({ text: z.string().trim().min(1).max(1600) });

export async function interpretTaste(req: Request, res: Response) {
    try {
        await requestUser(req);
    } catch {
        res.status(401).json({ error: 'Invalid authentication' });
        return;
    }
    const request = body.safeParse(req.body);
    if (!request.success) {
        res.status(400).json({ error: 'Enter a taste prompt of 1–1600 characters' });
        return;
    }
    try {
        const { text } = request.data;
        const moderation = await checkModeration(text);
        if (moderation.flagged) {
            res.json({ needsConfirmation: true, sanitizedSuggestion: moderation.sanitized, explain: moderation.reason });
            return;
        }
        res.json(await provider.parseTaste(text));
    } catch {
        res.status(503).json({ error: 'Taste interpretation is temporarily unavailable' });
    }
}
