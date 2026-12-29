import { Router } from 'express';
import { classifyAndRecommend } from '../controllers/recommendationController';
import { getRecommendations, recommend } from '../controllers/recommendController';
import { metadataError, tmdbService } from '../services/tmdbService';
import { interpretTaste } from '../controllers/tasteController';

const router = Router();
const requests = new Map<string, { count: number; expires: number }>();

router.use((req, res, next) => {
    const now = Date.now();
    const address = req.ip ?? 'unknown';
    let window = requests.get(address);
    if (!window || window.expires <= now) {
        if (requests.size >= 2048) {
            for (const [ip, entry] of requests) if (entry.expires <= now) requests.delete(ip);
            if (requests.size >= 2048) {
                res.set('Retry-After', '60').status(429).json({ error: 'Please try again shortly' });
                return;
            }
        }
        window = { count: 0, expires: now + 60_000 };
        requests.set(address, window);
    }
    if (++window.count > 45) {
        res.set('Retry-After', String(Math.ceil((window.expires - now) / 1000)))
            .status(429).json({ error: 'Too many requests' });
        return;
    }
    next();
});

router.post('/interpret-taste', interpretTaste);
router.post('/recommend', recommend);
router.get('/recommend', getRecommendations);
router.post('/classify-and-recommend', classifyAndRecommend);

router.get<{ 0: string }>('/metadata/*', async (req, res) => {
    const path = req.params[0];
    const title = /^(movie|tv)\/[1-9]\d{0,11}$/.test(path);
    const query = typeof req.query.query === 'string' ? req.query.query.trim() : undefined;
    if (query && query.length > 160) {
        res.status(400).json({ error: 'Search query is too long' });
        return;
    }
    const request = tmdbService.appMetadata(path, query);
    if (!request) {
        res.status(400).json({ code: 'INVALID_METADATA_REQUEST' });
        return;
    }
    try {
        const data = await request;
        const record = data as { id?: number; title?: string; name?: string; results?: unknown; genres?: unknown } | null;
        const valid = title
            ? record?.id === Number(path.split('/')[1]) && typeof (path.startsWith('tv/') ? record?.name : record?.title) === 'string'
            : Array.isArray(path === 'genre/movie/list' ? record?.genres : record?.results);
        if (!valid) res.status(502).json({ code: 'METADATA_MALFORMED' });
        else res.json(data);
    } catch (error) {
        const failure = metadataError(error, title);
        if (failure.retrySeconds) res.set('Retry-After', String(failure.retrySeconds));
        res.status(failure.status).json({ code: failure.code });
    }
});

export const apiRoutes = router;
