import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, onSnapshot, runTransaction, Timestamp } from 'firebase/firestore';
import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useLocalSync } from '../hooks/useLocalSync';
import { db } from '../services/firebase';
import { useAuth } from './AuthContext';

export interface UserProfile {
    uid: string;
    email: string;
    username: string;
    avatarId: number | string;
    createdAt?: Timestamp | string;
    updatedAt?: Timestamp | string;
    aiPromptHistory?: string[];
    preferences?: {
        mode: 'manual' | 'ai';
        manualGenres?: number[];
        manualMoods?: string[];
        lastParsedConstraints?: any;
        tasteText?: string;
    };
}

type ProfilePatch = Partial<UserProfile> & { uid: string };
export const profileResource = {
    name: 'profile',
    empty: null as UserProfile | null,
    apply: (base: UserProfile | null, patch: ProfilePatch) => ({ ...base, ...patch }) as UserProfile,
    compact: (older: ProfilePatch, newer: ProfilePatch) => ({ ...older, ...newer }),
    hasData: (profile: UserProfile | null) => profile !== null,
    migrate: async (uid: string) => {
        if (!uid.startsWith('guest_')) return null;
        const raw = await AsyncStorage.getItem(`guest_profile_${uid}`);
        if (raw === null) return null;
        const profile = JSON.parse(raw) as UserProfile;
        if (profile?.uid !== uid || typeof profile.username !== 'string') throw new Error('Invalid legacy profile');
        return profile;
    },
    subscribe: (uid: string, accept: (profile: UserProfile | null) => void, onError: () => void) =>
        onSnapshot(doc(db, 'users', uid), { includeMetadataChanges: true }, snapshot => {
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
            const data = snapshot.data();
            if (!data) { accept(null); return; }
            const { _recentOperations, ...fields } = data;
            accept({ ...fields, uid } as UserProfile);
        }, onError),
    send: (uid: string, patch: ProfilePatch, operationId: string) => runTransaction(db, async transaction => {
        const ref = doc(db, 'users', uid);
        const current = await transaction.get(ref);
        const previous: unknown = current.data()?._recentOperations;
        const recent = Array.isArray(previous) ? previous.filter(id => typeof id === 'string').slice(-11) : [];
        if (recent.includes(operationId)) {
            const { _recentOperations, ...fields } = current.data() ?? {};
            return { ...fields, uid };
        }
        const payload = {
            ...patch,
            ...(!current.exists() ? { createdAt: patch.createdAt ?? patch.updatedAt } : {}),
            _recentOperations: [...recent, operationId],
        };
        transaction.set(ref, payload, { mergeFields: Object.keys(payload) });
        return patch;
    }, { maxAttempts: 2 }),
};

interface ProfileContextType {
    profile: UserProfile | null;
    loading: boolean;
    preparingCloud: boolean;
    saveUserProfile: (data: ProfilePatch) => Promise<void>;
}

const ProfileContext = createContext<ProfileContextType>({} as ProfileContextType);

export function ProfileProvider({ children }: { children: React.ReactNode }) {
    const { user } = useAuth();
    const { data: profile, status, mutate } = useLocalSync(user?.uid, profileResource);
    const loading = status === 'loading';
    const preparingCloud = !!user && !user.uid.startsWith('guest_') && !profile && (status === 'local' || status === 'error');
    const saveUserProfile = useCallback((data: ProfilePatch) => {
        if (user?.uid !== data.uid) return Promise.reject(new Error('Account changed'));
        const now = new Date().toISOString();
        return mutate(current => ({
            ...JSON.parse(JSON.stringify(data)) as ProfilePatch,
            updatedAt: now,
            ...(current || !data.uid.startsWith('guest_') ? {} : { createdAt: now }),
        }));
    }, [user?.uid, mutate]);
    const value = useMemo(() => ({ profile, loading, preparingCloud, saveUserProfile }), [profile, loading, preparingCloud, saveUserProfile]);

    return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export const useProfile = () => useContext(ProfileContext);
