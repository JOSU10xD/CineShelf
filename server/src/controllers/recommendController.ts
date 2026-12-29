import { Request, Response } from 'express';
import NodeCache from 'node-cache';
import { z } from 'zod';
import { db } from '../services/firebaseService';
import { checkModeration } from '../services/moderationService';
import { generateRecommendations } from '../services/recommendations';
import { requestUser } from '../services/requestAuth';
import { ParsedConstraints, TasteDiagnostics, tasteSchema } from '../services/taste/types';

const preferencesSchema = z.object({
    manualGenres: z.array(z.number().int().positive()).max(24).optional(),
    manualMoods: z.array(z.string().max(80)).max(12).optional(),
    lastParsedConstraints: tasteSchema.optional(),
});
const requestSchema = z.object({
    mode: z.enum(['manual', 'ai']),
    forceRefresh: z.boolean().optional(),
    randomize: z.boolean().optional(),
    cursor: z.number().int().min(1).max(5).optional(),
    preferences: preferencesSchema.optional(),
});
type Payload = Awaited<ReturnType<typeof generateRecommendations>> & {
    createdAt: string;
    mode: 'ai' | 'manual';
    constraints: ParsedConstraints;
    diagnostics?: TasteDiagnostics;
};
const inflight = new Map<string, Promise<Payload>>();
const recent = new NodeCache({ stdTTL: 900, maxKeys: 120, useClones: false });

export async function recommend(req: Request, res: Response) {
    let uid: string | null;
    try {
        uid = await requestUser(req);
    } catch {
        res.status(401).json({ error: 'Invalid authentication' });
        return;
    }

    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recommendation preferences' });
        return;
    }

    const { mode, forceRefresh, randomize, cursor } = parsed.data;
    const page = cursor ?? 1;
    try {
        let preferences = parsed.data.preferences;
        if (uid && (mode === 'ai' ? !preferences?.lastParsedConstraints : !preferences?.manualGenres)) {
            const profile = await db.collection('users').doc(uid).get();
            const legacy = profile.data()?.preferences ??
                (await db.collection('users').doc(uid).collection('prefs').doc('main').get()).data();
            const saved = preferencesSchema.safeParse(legacy);
            if (saved.success) preferences = saved.data;
        }
        const constraints: ParsedConstraints | undefined = mode === 'ai' ? preferences?.lastParsedConstraints
            : {
                input: 'manual', languages: [],
                genres: preferences?.manualGenres?.map(id => ({ id, name: '', confidence: 1 })),
                mediaType: 'both',
                moods: preferences?.manualMoods ?? [], confidence: 1, explain: '',
            };
        if (!constraints || (mode === 'manual' && !preferences?.manualGenres)) {
            res.status(400).json({ error: 'Set your taste preferences first' });
            return;
        }
        if ((await checkModeration(constraints.input)).flagged) {
            res.status(400).json({ error: 'Revise your taste prompt before continuing' });
            return;
        }
        const fingerprint = JSON.stringify([uid, mode, constraints, page]);
        const refresh = !!(forceRefresh || randomize);
        const cached = refresh || constraints.fallback ? undefined : recent.get<Payload>(fingerprint);
        if (cached) {
            res.json(cached);
            return;
        }

        let generation = inflight.get(fingerprint);
        if (!generation) {
            if (inflight.size >= 12) {
                res.set('Retry-After', '5').status(503).json({ error: 'Recommendation service is busy' });
                return;
            }
            const createdAt = new Date().toISOString();
            generation = generateRecommendations(constraints, refresh, undefined, page).then(result => {
                const payload: Payload = {
                    ...result,
                    createdAt,
                    mode,
                    constraints,
                    ...(constraints.diagnostics ? { diagnostics: constraints.diagnostics } : {}),
                };
                if (!constraints.fallback) {
                    if (recent.keys().length >= 120) recent.del(recent.keys()[0]);
                    recent.set(fingerprint, payload);
                }
                return payload;
            });
            inflight.set(fingerprint, generation);
            const cleanup = () => inflight.delete(fingerprint);
            void generation.then(cleanup, cleanup);
            if (uid && page === 1) {
                const ref = db.collection('users').doc(uid).collection('recommendations').doc('latest');
                void generation.then(payload => {
                    if (!payload.items.length) return;
                    return db.runTransaction(async transaction => {
                        const current = await transaction.get(ref);
                        if (String(current.data()?.createdAt ?? '') > createdAt) return;
                        transaction.set(ref, JSON.parse(JSON.stringify(payload)));
                    });
                }).catch(() => {});
            }
        }
        res.json(await generation);
    } catch {
        res.status(503).json({ error: 'Recommendation metadata is temporarily unavailable' });
    }
}

export async function getRecommendations(req: Request, res: Response) {
    let uid: string | null;
    try {
        uid = await requestUser(req);
    } catch {
        uid = null;
    }
    if (!uid) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }
    try {
        const latest = await db.collection('users').doc(uid).collection('recommendations').doc('latest').get();
        if (!latest.exists) {
            res.status(404).json({ error: 'No saved recommendations' });
            return;
        }
        res.json(latest.data());
    } catch {
        res.status(503).json({ error: 'Saved recommendations are temporarily unavailable' });
    }
}
