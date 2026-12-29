import 'dotenv/config';
import { App, cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function adminApp(): App {
    if (getApps().length) return getApp();
    const configured = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
    // Let guest-only development start without private Firebase credentials.
    if (!configured) return initializeApp();
    try {
        const serviceAccount = JSON.parse(Buffer.from(configured, 'base64').toString('utf8'));
        return initializeApp({ credential: cert(serviceAccount) });
    } catch {
        throw new Error('Firebase service account configuration is invalid');
    }
}

const app = adminApp();
export const db = getFirestore(app);
export const auth = getAuth(app);
