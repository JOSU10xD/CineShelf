module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE === 'production') {
    require('./scripts/release-api-url.cjs').requireReleaseApiUrl(process.env.EXPO_PUBLIC_API_BASE_URL);
    if (process.env.EXPO_PUBLIC_TMDB_API_KEY || process.env.EXPO_PUBLIC_TMDB_ACCESS_TOKEN) {
      throw new Error('Production metadata must use the server proxy');
    }
  }
  const clientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const googleScheme = clientId?.endsWith('.apps.googleusercontent.com')
    ? 'com.googleusercontent.apps.' + clientId.split('.')[0]
    : undefined;
  const iosSchemes = [config.ios?.scheme, googleScheme].flat().filter(Boolean);
  const schemes = [config.scheme, iosSchemes, config.ios?.bundleIdentifier].flat().filter(Boolean);
  return {
    ...config,
    plugins: [...(config.plugins || []), "expo-background-task", "expo-web-browser"],
    ios: {
      ...config.ios,
      ...(iosSchemes.length && { scheme: iosSchemes }),
      ...(schemes.length && {
        infoPlist: {
          ...config.ios?.infoPlist,
          CFBundleURLTypes: [
            ...(config.ios?.infoPlist?.CFBundleURLTypes || []),
            { CFBundleURLSchemes: [...new Set(schemes)] },
          ],
        },
      }),
    },
    android: {
      ...config.android,
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON || "./google-services.json",
    },
  };
};
