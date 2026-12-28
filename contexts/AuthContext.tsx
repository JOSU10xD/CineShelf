import { makeRedirectUri } from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import {
    signOut as firebaseSignOut,
    GoogleAuthProvider,
    onAuthStateChanged,
    signInWithCredential,
    User
} from 'firebase/auth';
import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from '../services/firebase';
import { cancelRecommendations } from '../services/recommendations';

WebBrowser.maybeCompleteAuthSession();

const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const googleIosRedirect = googleIosClientId?.endsWith('.apps.googleusercontent.com')
    ? 'com.googleusercontent.apps.' + googleIosClientId.split('.')[0] + ':/oauthredirect'
    : undefined;

interface AuthContextType {
    user: User | null;
    guestUid?: string;
    loading: boolean;
    signInWithGoogle: () => Promise<void>;
    signInAsGuest: () => Promise<void>;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [guestUser, setGuestUser] = useState<User | null>(null);
    const [authLoaded, setAuthLoaded] = useState(false);
    const [guestLoaded, setGuestLoaded] = useState(false);
    const [guestActive, setGuestActive] = useState(false);

    const [request, , promptAsync] = Google.useIdTokenAuthRequest({
        clientId: '683253241088-cjr7ahqm70ltt8hgrn1hmjb3iedeohpf.apps.googleusercontent.com',
        iosClientId: googleIosClientId || '683253241088-cjr7ahqm70ltt8hgrn1hmjb3iedeohpf.apps.googleusercontent.com',
        androidClientId: '683253241088-i51hgd7rtdnnk0irib8vqno7bs5pdj2v.apps.googleusercontent.com',
        redirectUri: makeRedirectUri({
            scheme: 'cineshelf',
            native: Platform.OS === 'ios' ? googleIosRedirect : undefined,
        }),
    });

    useEffect(() => {
        const loadGuest = async () => {
            try {
                const [[, storedGuest], [, guestDisabled]] = await AsyncStorage.multiGet(['guest_user', 'guest_session_disabled']);
                if (storedGuest) {
                    setGuestUser(JSON.parse(storedGuest));
                    setGuestActive(guestDisabled !== 'true');
                }
            } catch {
                setGuestActive(false);
            } finally {
                setGuestLoaded(true);
            }
        };
        loadGuest();

        const unsubscribe = onAuthStateChanged(auth, currentUser => {
            setUser(currentUser);
            setAuthLoaded(true);
        });
        return unsubscribe;
    }, []);

    const signInWithGoogle = async () => {
        if (!request) throw new Error('Google sign-in is loading');
        const result = await promptAsync();
        if (result.type === 'success') {
            await signInWithCredential(auth, GoogleAuthProvider.credential(result.params.id_token));
        } else if (result.type === 'error') {
            throw new Error('Google sign-in failed');
        }
    };

    const signInAsGuest = async () => {
        if (auth.currentUser) throw new Error('Sign out first');
        const guest = guestUser ?? ({
            uid: `guest_${Date.now()}`,
            email: null,
            isAnonymous: true,
            displayName: 'Guest',
            photoURL: null,
        } as User);
        await AsyncStorage.multiSet([
            ['guest_user', JSON.stringify({ uid: guest.uid, email: null, isAnonymous: true, displayName: 'Guest', photoURL: null })],
            ['guest_session_disabled', 'false'],
        ]);
        setGuestUser(guest);
        setGuestActive(true);
    };

    const signOut = async () => {
        await AsyncStorage.setItem('guest_session_disabled', 'true');
        setGuestActive(false);
        if (auth.currentUser) await firebaseSignOut(auth);
    };

    const effectiveUser = user ?? (guestActive ? guestUser : null);
    useEffect(() => {
        const uid = effectiveUser?.uid;
        return () => { if (uid) cancelRecommendations(uid); };
    }, [effectiveUser?.uid]);

    const loading = !authLoaded || !guestLoaded;

    const value = {
        user: loading ? null : effectiveUser,
        guestUid: guestUser?.uid,
        loading,
        signInWithGoogle,
        signInAsGuest,
        signOut
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);
