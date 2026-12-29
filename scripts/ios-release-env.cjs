const { requireReleaseApiUrl } = require('./release-api-url.cjs');

const required = [
    'EXPO_PUBLIC_API_BASE_URL',
    ...['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID']
        .map(name => 'EXPO_PUBLIC_FIREBASE_' + name),
    'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
];

const missing = required.filter(name => !process.env[name]?.trim());
if (missing.length) throw new Error('Missing repository configuration: ' + missing.join(', '));

requireReleaseApiUrl(process.env.EXPO_PUBLIC_API_BASE_URL);

if (!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID)) {
    throw new Error('Configure EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID with the OAuth client for com.cineshelf');
}

const forbidden = [
    'OPENROUTER_API_KEY', 'FIREBASE_SERVICE_ACCOUNT_BASE64',
    'TMDB_API_KEY', 'EXPO_PUBLIC_TMDB_API_KEY', 'EXPO_PUBLIC_TMDB_ACCESS_TOKEN',
];
if (forbidden.some(name => process.env[name])) throw new Error('Remove server credentials from the IPA build environment');
console.log('Required public release configuration is present');
