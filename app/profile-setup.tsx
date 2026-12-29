import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
    Modal
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../hooks/useAuth';
import { useUserProfile } from '../hooks/useUserProfile';
import { recommendationApi } from '../services/recommendationApi';
import { loadRecommendations } from '../services/recommendations';
import type { UserProfile } from '../contexts/ProfileContext';
import { tmdbService } from '../services/tmdb';
import { Ionicons } from '@expo/vector-icons';

// Avatar assets mapping
const AVATARS = [
    { id: 1, source: { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-sunglasses_23-2149436188.jpg' } },
    { id: 2, source: { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-pink-hair_23-2149436186.jpg' } },
    { id: 3, source: { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-glasses_23-2149436190.jpg' } },
    { id: 4, source: { uri: 'https://img.freepik.com/free-psd/3d-illustration-person_23-2149436192.jpg' } },
];

const MOODS = ['Uplifting', 'Melancholic', 'Nostalgic', 'Action-packed', 'Romantic', 'Dark', 'Thought-provoking', 'Relaxing'];

const STATIC_GENRES = [
    { id: 28, name: 'Action' },
    { id: 12, name: 'Adventure' },
    { id: 16, name: 'Animation' },
    { id: 35, name: 'Comedy' },
    { id: 80, name: 'Crime' },
    { id: 99, name: 'Documentary' },
    { id: 18, name: 'Drama' },
    { id: 10751, name: 'Family' },
    { id: 14, name: 'Fantasy' },
    { id: 36, name: 'History' },
    { id: 27, name: 'Horror' },
    { id: 10402, name: 'Music' },
    { id: 9648, name: 'Mystery' },
    { id: 10749, name: 'Romance' },
    { id: 878, name: 'Science Fiction' },
    { id: 53, name: 'Thriller' },
    { id: 10752, name: 'War' },
    { id: 37, name: 'Western' }
];

export default function ProfileSetupScreen({ initialStep, initialMode }: { initialStep?: 'profile' | 'taste', initialMode?: 'manual' | 'ai' }) {
    const { user } = useAuth();
    const { profile, saveUserProfile } = useUserProfile(user?.uid);
    const { theme } = useTheme();
    const insets = useSafeAreaInsets();
    const router = useRouter();

    const params = useLocalSearchParams();
    const [step, setStep] = useState<'profile' | 'taste'>(initialStep || (params.initialStep as 'profile' | 'taste') || 'profile');

    // Profile State
    const [username, setUsername] = useState('');
    const [selectedAvatarId, setSelectedAvatarId] = useState<number>(1);
    const [saving, setSaving] = useState(false);

    // Taste State
    const [tasteMode, setTasteMode] = useState<'manual' | 'ai'>(initialMode || 'manual');
    const [genres, setGenres] = useState<{ id: number; name: string }[]>(STATIC_GENRES);
    const [selectedGenres, setSelectedGenres] = useState<number[]>([]);
    const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
    const [tasteText, setTasteText] = useState('');
    const [parsedConstraints, setParsedConstraints] = useState<any>(null);
    const [generating, setGenerating] = useState(false);
    const [stage, setStage] = useState('Saving your taste?');
    const operation = useRef<AbortController | null>(null);
    useEffect(() => () => operation.current?.abort(), [user?.uid]);
    const [moderation, setModeration] = useState<string>();
    const [tasteError, setTasteError] = useState('');
    const [showHistory, setShowHistory] = useState(false);

    // Track if initial profile values have been prefilled
    const [isPrefilled, setIsPrefilled] = useState(false);

    // Prefill states when profile context loads
    useEffect(() => {
        if (profile && !isPrefilled) {
            if (profile.username) {
                setUsername(profile.username);
            }
            if (profile.avatarId) {
                setSelectedAvatarId(Number(profile.avatarId));
            }
            if (profile.preferences) {
                if (profile.preferences.mode && !initialMode) {
                    setTasteMode(profile.preferences.mode);
                }
                if (profile.preferences.tasteText) {
                    setTasteText(profile.preferences.tasteText);
                }
                if (profile.preferences.manualGenres) {
                    setSelectedGenres(profile.preferences.manualGenres);
                }
                if (profile.preferences.manualMoods) {
                    setSelectedMoods(profile.preferences.manualMoods);
                }
                if (profile.preferences.lastParsedConstraints) {
                    setParsedConstraints(profile.preferences.lastParsedConstraints);
                }
            }
            setIsPrefilled(true);
        }
    }, [profile, isPrefilled, initialMode]);

    useEffect(() => {
        if (step === 'taste') {
            loadGenres();
        }
    }, [step]);

    const loadGenres = async () => {
        const g = await tmdbService.getGenres();
        if (g.length) setGenres(g);
    };

    const handleSaveProfile = async () => {
        if (!username.trim()) {
            Alert.alert('Error', 'Please enter a username');
            return;
        }
        if (!user) return;

        setSaving(true);
        try {
            await saveUserProfile({
                uid: user.uid,
                email: user.email || '',
                username: username.trim(),
                avatarId: selectedAvatarId,
            });
            setStep('taste');
        } catch {
            Alert.alert('Error', 'Failed to save profile');
        } finally {
            setSaving(false);
        }
    };

    const toggleGenre = (id: number) => {
        if (selectedGenres.includes(id)) {
            setSelectedGenres(selectedGenres.filter(g => g !== id));
        } else {
            setSelectedGenres([...selectedGenres, id]);
        }
    };

    const toggleMood = (mood: string) => {
        if (selectedMoods.includes(mood)) {
            setSelectedMoods(selectedMoods.filter(m => m !== mood));
        } else {
            setSelectedMoods([...selectedMoods, mood]);
        }
    };

    const handleFinish = async () => {
        if (!user || operation.current) return;
        const text = tasteText.trim();
        if (tasteMode === 'ai' && !text) {
            Alert.alert('Describe your taste', 'Add a title, a plot clue, or the kinds of stories you enjoy.');
            return;
        }
        const request = new AbortController();
        operation.current = request;
        setGenerating(true);
        setTasteError('');
        setModeration(undefined);
        try {
            let preferences: NonNullable<UserProfile['preferences']>;
            if (tasteMode === 'manual') {
                preferences = { mode: 'manual', manualGenres: selectedGenres, manualMoods: selectedMoods };
            } else {
                setStage('Reading your request?');
                const constraints = parsedConstraints?.input === text && !parsedConstraints?.needsConfirmation
                    ? parsedConstraints
                    : await recommendationApi.interpretTaste(user.uid, text, request.signal);
                if (request.signal.aborted) return;
                if (constraints?.needsConfirmation) {
                    setModeration(String(constraints.sanitizedSuggestion ?? ''));
                    return;
                }
                if (typeof constraints?.input !== 'string' || !Array.isArray(constraints.languages)) throw new Error('Invalid taste response');
                setParsedConstraints(constraints);
                preferences = { mode: 'ai', lastParsedConstraints: constraints, tasteText: text };
            }
            setStage('Saving your taste?');
            await saveUserProfile({
                uid: user.uid,
                preferences,
                ...(tasteMode === 'ai' ? { aiPromptHistory: [text, ...(profile?.aiPromptHistory ?? []).filter(value => value !== text)].slice(0, 10) } : {}),
            });
            if (request.signal.aborted) return;
            setStage('Finding titles on TMDb?');
            try {
                await loadRecommendations(user.uid, preferences, true);
            } catch {
                // Discover keeps the last saved results and can resume this request.
            }
            if (!request.signal.aborted) router.replace('/(tabs)/discover');
        } catch {
            if (!request.signal.aborted) setTasteError('Could not update your taste. Please try again.');
        } finally {
            if (operation.current === request) operation.current = null;
            if (!request.signal.aborted) setGenerating(false);
        }
    };

    const handleSkip = async () => {
        if (!user || operation.current) return;
        try {
            if (!profile?.preferences) await saveUserProfile({
                uid: user.uid,
                preferences: { mode: 'manual', manualGenres: [], manualMoods: [] },
            });
            router.replace('/(tabs)/discover');
        } catch {
            Alert.alert('Could not save setup', 'Please try again.');
        }
    };

    if (step === 'profile') {
        return (
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.container, { backgroundColor: theme.colors.background }]}>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
                    <Text style={[styles.title, { color: theme.colors.primary }]}>Setup Profile</Text>
                    <Text style={[styles.subtitle, { color: theme.colors.secondary }]}>
                        Choose a username and avatar
                    </Text>

                    <View style={styles.inputContainer}>
                        <Text style={[styles.label, { color: theme.colors.text }]}>Username</Text>
                        <TextInput
                            style={[
                                styles.input,
                                {
                                    backgroundColor: theme.colors.card,
                                    color: theme.colors.text,
                                    borderColor: theme.colors.border
                                }
                            ]}
                            value={username}
                            onChangeText={setUsername}
                            placeholder="Enter username"
                            placeholderTextColor={theme.colors.secondary}
                            maxLength={20}
                        />
                    </View>

                    <Text style={[styles.label, { color: theme.colors.text, marginTop: 24 }]}>Choose Avatar</Text>
                    <View style={styles.avatarGrid}>
                        {AVATARS.map((avatar) => (
                            <TouchableOpacity
                                key={avatar.id}
                                onPress={() => setSelectedAvatarId(avatar.id)}
                                style={[
                                    styles.avatarOption,
                                    selectedAvatarId === avatar.id && {
                                        borderColor: theme.colors.primary,
                                        borderWidth: 3
                                    }
                                ]}
                            >
                                <Image source={avatar.source} style={styles.avatarImage} />
                            </TouchableOpacity>
                        ))}
                    </View>

                    <TouchableOpacity accessibilityRole="button"
                        style={[
                            styles.saveButton,
                            { backgroundColor: theme.colors.primary },
                            saving && { opacity: 0.7 }
                        ]}
                        onPress={handleSaveProfile}
                        disabled={saving}
                    >
                        <Text style={[styles.saveButtonText, { color: theme.colors.onPrimary }]}>
                            {saving ? 'Saving...' : 'Next: Taste Preferences'}
                        </Text>
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>
        );
    }

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.container, { backgroundColor: theme.colors.background }]}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
                <Text style={[styles.title, { color: theme.colors.primary }]}>Your Taste</Text>
                <Text style={[styles.subtitle, { color: theme.colors.secondary }]}>
                    {"Help us recommend movies you'll love"}
                </Text>

                <View style={[styles.toggleContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                    <TouchableOpacity
                        style={[styles.toggleButton, tasteMode === 'manual' && { backgroundColor: theme.colors.primary }]}
                        onPress={() => setTasteMode('manual')}
                    >
                        <Text style={[styles.toggleText, { color: tasteMode === 'manual' ? theme.colors.onPrimary : theme.colors.secondary }]}>Manual</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.toggleButton, tasteMode === 'ai' && { backgroundColor: theme.colors.primary }]}
                        onPress={() => setTasteMode('ai')}
                    >
                        <Text style={[styles.toggleText, { color: tasteMode === 'ai' ? theme.colors.onPrimary : theme.colors.secondary }]}>AI Magic</Text>
                    </TouchableOpacity>
                </View>

                {tasteMode === 'manual' ? (
                    <>
                        <Text style={[styles.label, { color: theme.colors.text, marginTop: 20 }]}>Favorite Genres</Text>
                        <View style={styles.chipContainer}>
                            {genres.map((g) => (
                                <TouchableOpacity
                                    key={g.id}
                                    style={[
                                        styles.chip,
                                        { borderColor: theme.colors.border },
                                        selectedGenres.includes(g.id) && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }
                                    ]}
                                    onPress={() => toggleGenre(g.id)}
                                >
                                    <Text style={[styles.chipText, { color: selectedGenres.includes(g.id) ? theme.colors.onPrimary : theme.colors.text }]}>
                                        {g.name}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <Text style={[styles.label, { color: theme.colors.text, marginTop: 20 }]}>Current Mood</Text>
                        <View style={styles.chipContainer}>
                            {MOODS.map((m) => (
                                <TouchableOpacity
                                    key={m}
                                    style={[
                                        styles.chip,
                                        { borderColor: theme.colors.border },
                                        selectedMoods.includes(m) && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }
                                    ]}
                                    onPress={() => toggleMood(m)}
                                >
                                    <Text style={[styles.chipText, { color: selectedMoods.includes(m) ? theme.colors.onPrimary : theme.colors.text }]}>
                                        {m}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </>
                ) : (
                    <>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 8 }}>
                            <Text style={[styles.label, { color: theme.colors.text, marginBottom: 0 }]}>
                                {"Describe what you're looking for"}
                            </Text>
                            {profile?.aiPromptHistory && profile.aiPromptHistory.length > 0 && (
                                <TouchableOpacity 
                                    onPress={() => setShowHistory(!showHistory)} 
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                                >
                                    <Ionicons name="time-outline" size={16} color={theme.colors.primary} />
                                    <Text style={{ color: theme.colors.primary, fontSize: 14, fontWeight: '600' }}>
                                        {showHistory ? 'Hide History' : 'History'}
                                    </Text>
                                </TouchableOpacity>
                            )}
                        </View>

                        {showHistory && profile?.aiPromptHistory && profile.aiPromptHistory.length > 0 && (
                            <View style={[styles.historyContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                                <Text style={[styles.historyTitle, { color: theme.colors.secondary }]}>Recent Prompts</Text>
                                {profile.aiPromptHistory.map((prompt, index) => (
                                    <TouchableOpacity
                                        key={index}
                                        style={[styles.historyItem, index < profile.aiPromptHistory!.length - 1 && { borderBottomColor: theme.colors.border, borderBottomWidth: 1 }]}
                                        onPress={() => {
                                            setTasteText(prompt);
                                            setParsedConstraints(null);
                                            setShowHistory(false);
                                        }}
                                    >
                                        <Text style={{ color: theme.colors.text, fontSize: 14 }} numberOfLines={2}>
                                            {prompt}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}

                        <TextInput
                            style={[
                                styles.textArea,
                                {
                                    backgroundColor: theme.colors.card,
                                    color: theme.colors.text,
                                    borderColor: theme.colors.border
                                }
                            ]}
                            value={tasteText}
                            onChangeText={(text) => {
                                setTasteText(text);
                                setModeration(undefined);
                                setParsedConstraints(null);
                            }}
                            placeholder="e.g., 80s sci-fi with synthwave vibes, or sad romantic movies"
                            placeholderTextColor={theme.colors.secondary}
                            multiline
                            numberOfLines={4}
                            maxLength={1600}
                        />
                        {moderation !== undefined && (
                            <View style={[styles.inputContainer, { backgroundColor: theme.colors.card, padding: 12, borderRadius: 8 }]}>
                                <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.text }}>
                                    Review your request before continuing.
                                </Text>
                                {!!moderation && (
                                    <TouchableOpacity accessibilityRole="button" onPress={() => {
                                        setTasteText(moderation);
                                        setModeration(undefined);
                                        setParsedConstraints(null);
                                    }} style={{ paddingVertical: 12 }}>
                                        <Text style={{ color: theme.colors.primary }}>Use suggested revision</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        )}
                    </>
                )}

                {!!tasteError && <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.error }}>{tasteError}</Text>}
                <TouchableOpacity accessibilityRole="button"
                    style={[
                        styles.saveButton,
                        { backgroundColor: theme.colors.primary },
                        generating && { opacity: 0.7 }
                    ]}
                    onPress={handleFinish}
                    disabled={generating}
                >
                    <Text style={[styles.saveButtonText, { color: theme.colors.onPrimary }]}>
                        {generating ? 'Finding Movies...' : 'Show Recommendations'}
                    </Text>
                </TouchableOpacity>
 
                <TouchableOpacity accessibilityRole="button" onPress={handleSkip} style={{ marginTop: 8, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={{ color: theme.colors.secondary }}>Skip for now</Text>
                </TouchableOpacity>
            </ScrollView>

            <Modal
                transparent
                visible={generating}
                animationType="fade"
                onRequestClose={() => {}}
            >
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalContent, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                        <ActivityIndicator size="large" color={theme.colors.primary} />
                        <Text style={[styles.progressText, { color: theme.colors.text, marginTop: 16 }]}>
                            {stage}
                        </Text>
                    </View>
                </View>
            </Modal>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    scrollContent: {
        padding: 24,
    },
    title: {
        fontSize: 32,
        fontWeight: 'bold',
        marginBottom: 8,
    },
    subtitle: {
        fontSize: 16,
        marginBottom: 30,
    },
    inputContainer: {
        gap: 8,
    },
    label: {
        fontSize: 16,
        fontWeight: '600',
        marginBottom: 8,
    },
    input: {
        height: 50,
        borderRadius: 8,
        paddingHorizontal: 16,
        fontSize: 16,
        borderWidth: 1,
    },
    textArea: {
        height: 100,
        borderRadius: 8,
        padding: 16,
        fontSize: 16,
        borderWidth: 1,
        textAlignVertical: 'top',
    },
    avatarGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 16,
        marginTop: 8,
    },
    avatarOption: {
        width: 70,
        height: 70,
        borderRadius: 35,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'transparent',
    },
    avatarImage: {
        width: '100%',
        height: '100%',
    },
    saveButton: {
        marginTop: 40,
        height: 56,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
    },
    saveButtonText: {
        color: '#fff',
        fontSize: 18,
        fontWeight: 'bold',
    },
    toggleContainer: {
        flexDirection: 'row',
        borderRadius: 8,
        borderWidth: StyleSheet.hairlineWidth,
        padding: 4,
        marginBottom: 20,
    },
    toggleButton: {
        flex: 1,
        paddingVertical: 10,
        alignItems: 'center',
        borderRadius: 6,
    },
    toggleText: {
        fontWeight: '600',
    },
    chipContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    chip: {
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
    },
    chipText: {
        fontSize: 14,
        fontWeight: '500',
    },
    smallButton: {
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 8,
        alignSelf: 'flex-start',
    },
    smallButtonText: {
        color: '#fff',
        fontWeight: '600',
    },
    previewBox: {
        marginTop: 16,
        padding: 16,
        borderRadius: 8,
        borderWidth: 1,
    },
    previewTitle: {
        fontWeight: 'bold',
        marginBottom: 8,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContent: {
        width: '85%',
        borderRadius: 8,
        padding: 32,
        alignItems: 'center',
        borderWidth: 1,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 8,
    },
    progressContainer: {
        width: 140,
        height: 140,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 24,
    },
    progressBackground: {
        width: 140,
        height: 140,
        borderRadius: 70,
        borderWidth: 6,
        position: 'absolute',
        opacity: 0.15,
    },
    progressArc: {
        width: 140,
        height: 140,
        borderRadius: 70,
        borderWidth: 6,
        borderColor: 'transparent',
        position: 'absolute',
    },
    progressInner: {
        width: 120,
        height: 120,
        borderRadius: 60,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.05)',
    },
    progressText: {
        fontSize: 28,
        fontWeight: '800',
        fontFamily: 'System',
    },
    loadingTitle: {
        fontSize: 20,
        fontWeight: '700',
        marginBottom: 10,
        textAlign: 'center',
        fontFamily: 'System',
    },
    loadingSubtitle: {
        fontSize: 14,
        textAlign: 'center',
        paddingHorizontal: 16,
        fontStyle: 'italic',
        fontFamily: 'System',
        minHeight: 40,
    },
    historyContainer: {
        borderRadius: 8,
        borderWidth: 1,
        padding: 12,
        marginBottom: 16,
        gap: 8,
    },
    historyTitle: {
        fontSize: 12,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        letterSpacing: 1,
        marginBottom: 4,
    },
    historyItem: {
        paddingVertical: 10,
        paddingHorizontal: 4,
    },
});
