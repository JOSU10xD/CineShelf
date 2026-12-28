import dotenv from 'dotenv';
dotenv.config();

import cors from 'cors';
import express, { ErrorRequestHandler } from 'express';
import { apiRoutes } from './routes/api';
import { tmdbService } from './services/tmdbService';

export const app = express();
const PORT = process.env.PORT || 8080;
// Render puts a trusted ingress hop directly in front of this process.
if (process.env.RENDER === 'true') app.set('trust proxy', 1);

app.use(cors());
app.use(express.json({ limit: '10kb' }));


// Routes
app.use('/api/v1', apiRoutes);

app.get('/health', (req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
});

app.get('/ready', async (req, res) => {
    try {
        // Check Firestore
        await import('./services/firebaseService').then(m => m.db.listCollections());
        // Check TMDb
        const tmdbHealthy = await tmdbService.healthCheck();
        if (!tmdbHealthy) throw new Error('TMDb unreachable');
        res.json({ status: 'ready' });
    } catch (error) {
        res.status(503).json({ status: 'not ready' });
    }
});

const invalidRequest: ErrorRequestHandler = (error, _req, res, _next) => {
    const status = error?.status === 413 ? 413 : error?.status === 400 ? 400 : 500;
    res.status(status).json({ error: status < 500 ? 'Invalid request body' : 'Internal server error' });
};
app.use(invalidRequest);

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}
