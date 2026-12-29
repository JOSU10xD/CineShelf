import axios from 'axios';
import { Platform } from 'react-native';
import { auth } from './firebase';

const LOCALHOST = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
const API_URL = (process.env.EXPO_PUBLIC_API_BASE_URL || `http://${LOCALHOST}:8080/api/v1`).replace(/\/$/, '');

const getHeaders = async (uid: string) => {
    if (uid.startsWith('guest_') && !auth.currentUser) return {};
    const user = auth.currentUser;
    if (!user || user.uid !== uid) throw new Error('Account changed');
    const token = await user.getIdToken();
    if (auth.currentUser !== user) throw new Error('Account changed');
    return { Authorization: `Bearer ${token}` };
};

const http = axios.create({ baseURL: API_URL, timeout: 55_000 });

export const recommendationApi = {
    async interpretTaste(uid: string, text: string, signal?: AbortSignal) {
        const headers = await getHeaders(uid);
        const response = await http.post('/interpret-taste', { text }, { headers, signal });
        return response.data;
    },
    async recommend(
        uid: string,
        mode: 'ai' | 'manual',
        forceRefresh: boolean,
        preferences: unknown,
        signal: AbortSignal,
        cursor?: number,
    ) {
        const headers = await getHeaders(uid);
        const body = cursor !== undefined ? { mode, forceRefresh, preferences, cursor } : { mode, forceRefresh, preferences };
        const response = await http.post('/recommend', body, { headers, signal });
        return response.data;
    },
    async getRecommendations(uid: string, signal: AbortSignal) {
        const headers = await getHeaders(uid);
        const response = await http.get('/recommend', { headers, signal });
        return response.data;
    },
};
