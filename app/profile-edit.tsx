import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { obsidian } from '../components/ObsidianUI';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useUserProfile } from '../hooks/useUserProfile';

const AVATARS: Record<string, { uri: string }> = {
    '1': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-sunglasses_23-2149436188.jpg' },
    '2': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-pink-hair_23-2149436186.jpg' },
    '3': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person-with-glasses_23-2149436190.jpg' },
    '4': { uri: 'https://img.freepik.com/free-psd/3d-illustration-person_23-2149436192.jpg' },
};

export default function ProfileEditScreen() {
    const router = useRouter();
    const { theme } = useTheme();
    const { colors } = theme;
    const { user } = useAuth();
    const { profile, saveUserProfile } = useUserProfile(user?.uid);
    const insets = useSafeAreaInsets();
    const pending = useRef(false);
    const edited = useRef(false);
    const [username, setUsername] = useState(profile?.username || '');
    const [selectedAvatar, setSelectedAvatar] = useState(String(profile?.avatarId || '1'));
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (profile && !edited.current) {
            setUsername(profile.username);
            setSelectedAvatar(String(profile.avatarId));
        }
    }, [profile]);

    const handleSave = async () => {
        if (!user || pending.current) return;
        if (!username.trim()) {
            Alert.alert('Error', 'Username cannot be empty');
            return;
        }
        pending.current = true;
        setSaving(true);
        try {
            await saveUserProfile({ uid: user.uid, username: username.trim(), avatarId: Number(selectedAvatar) });
            router.back();
        } catch {
            Alert.alert('Error', 'Failed to update profile');
        } finally {
            pending.current = false;
            setSaving(false);
        }
    };

    return (
        <KeyboardAvoidingView
            style={[styles.container, { backgroundColor: colors.background }]}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <View style={[styles.header, { borderBottomColor: colors.border, paddingTop: insets.top + 8 }]}>
                <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
                    <Ionicons name="chevron-back" size={22} color={colors.text} />
                </TouchableOpacity>
                <Text style={[styles.headerTitle, { color: colors.text }]}>Edit Profile</Text>
                <TouchableOpacity onPress={handleSave} disabled={saving} style={[styles.saveButton, { opacity: saving ? 0.6 : 1 }]}>
                    {saving ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={[styles.saveText, { color: colors.primary }]}>Save</Text>}
                </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 20 }]}>
                <View style={styles.section}>
                    <Text style={[styles.label, { color: colors.secondary }]}>Avatar</Text>
                    <View style={styles.avatarGrid}>
                        {Object.keys(AVATARS).map(id => (
                            <Pressable
                                key={id}
                                onPress={() => { edited.current = true; setSelectedAvatar(id); }}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: selectedAvatar === id }}
                                accessibilityLabel={`Avatar ${id}`}
                                style={[
                                    styles.avatarOption,
                                    { borderColor: selectedAvatar === id ? colors.primary : colors.border, borderWidth: selectedAvatar === id ? 2 : StyleSheet.hairlineWidth },
                                ]}
                            >
                                <Image source={AVATARS[id]} style={styles.avatarImage} />
                                {selectedAvatar === id && (
                                    <View style={[styles.checkmark, { backgroundColor: colors.primary }]}>
                                        <Ionicons name="checkmark" size={12} color={colors.onPrimary} />
                                    </View>
                                )}
                            </Pressable>
                        ))}
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={[styles.label, { color: colors.secondary }]}>Display Name</Text>
                    <TextInput
                        style={[
                            styles.input,
                            { backgroundColor: colors.card, color: colors.text, borderColor: colors.border },
                        ]}
                        value={username}
                        onChangeText={value => { edited.current = true; setUsername(value); }}
                        placeholder="Enter username"
                        placeholderTextColor={colors.secondary}
                        maxLength={20}
                    />
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        paddingBottom: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    backButton: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 16, fontWeight: '600' },
    saveButton: { minWidth: 52, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
    saveText: { fontSize: 15, fontWeight: '600' },
    content: { padding: obsidian.gutter },
    section: { marginBottom: 28 },
    label: {
        fontSize: 11,
        fontWeight: '600',
        marginBottom: 12,
        textTransform: 'uppercase',
        letterSpacing: 1.1,
    },
    avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    avatarOption: {
        width: 72,
        height: 72,
        borderRadius: obsidian.radiusLg,
        overflow: 'hidden',
        position: 'relative',
    },
    avatarImage: { width: '100%', height: '100%' },
    checkmark: {
        position: 'absolute',
        bottom: 4,
        right: 4,
        width: 20,
        height: 20,
        borderRadius: 6,
        justifyContent: 'center',
        alignItems: 'center',
    },
    input: {
        height: 48,
        borderRadius: obsidian.radiusMd,
        paddingHorizontal: 14,
        fontSize: 15.5,
        borderWidth: StyleSheet.hairlineWidth,
    },
});
