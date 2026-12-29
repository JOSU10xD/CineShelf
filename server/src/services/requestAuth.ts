import { Request } from 'express';
import { auth } from './firebaseService';

export async function requestUser(req: Request): Promise<string | null> {
    const header = req.headers.authorization;
    if (header === undefined) return null;
    const match = /^Bearer ([^\s]+)$/.exec(header);
    if (!match) throw new Error('Invalid authorization');
    return (await auth.verifyIdToken(match[1])).uid;
}
