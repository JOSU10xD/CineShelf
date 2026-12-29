function requireReleaseApiUrl(value) {
    let api;
    try {
        api = new URL(value);
    } catch {
        throw new Error('EXPO_PUBLIC_API_BASE_URL must be a valid HTTPS URL');
    }
    if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash ||
        !api.hostname.includes('.') || /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(api.hostname) ||
        /\.(?:localhost|local|invalid)$/.test(api.hostname) || !/\/api\/v1\/?$/.test(api.pathname)) {
        throw new Error('EXPO_PUBLIC_API_BASE_URL must be a public HTTPS /api/v1 endpoint');
    }
    return api;
}

module.exports = { requireReleaseApiUrl };
