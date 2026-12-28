const required = [
    'EXPO_PUBLIC_API_BASE_URL',
    ...['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID']
        .map(name => 'EXPO_PUBLIC_FIREBASE_' + name),
    'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
];

const missing = required.filter(name => !process.env[name]?.trim());
if (missing.length) throw new Error('Missing repository configuration: ' + missing.join(', '));

let api;
try {
    api = new URL(process.env.EXPO_PUBLIC_API_BASE_URL);
} catch {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be a valid HTTPS URL');
}

if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash ||
    !api.hostname.includes('.') || /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(api.hostname) ||
    /\.(?:localhost|local|invalid)$/.test(api.hostname) || !/\/api\/v1\/?$/.test(api.pathname)) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be a public HTTPS /api/v1 endpoint');
}

if (!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID)) {
    throw new Error('Configure EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID with the OAuth client for com.cineshelf');
}

const forbidden = [
    'OPENROUTER_API_KEY', 'FIREBASE_SERVICE_ACCOUNT_BASE64',
    'TMDB_API_KEY', 'EXPO_PUBLIC_TMDB_API_KEY', 'EXPO_PUBLIC_TMDB_ACCESS_TOKEN',
];
if (forbidden.some(name => process.env[name])) throw new Error('Remove server credentials from the IPA build environment');
console.log('Required public release configuration is present');
