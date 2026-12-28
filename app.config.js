module.exports = ({ config }) => {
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
