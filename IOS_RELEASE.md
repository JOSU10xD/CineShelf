# CineShelf iOS Release

The workflow builds `com.cineshelf` version **1.0.0 (1)** on a standard macOS 15 Intel runner with Xcode 26.3. It follows the successful [Verdant Release build](https://github.com/JOSU10xD/verdant-ios-builds/actions/runs/47394421861). GitHub provides standard runner compute for public repositories. [Runner image](https://github.com/actions/runner-images/blob/main/images/macos/macos-15-Readme.md) · [Billing and usage](https://docs.github.com/en/actions/concepts/billing-and-usage)

The initial trigger is a push to `codex/cineshelf-ios-release`. The workflow is also dispatchable once GitHub recognizes it from its default branch. The Render workflow only listens to `deploy/server-free-host`. CocoaPods resolves the generated project on the runner. The JavaScript dependency graphs use the committed npm lockfiles. For the root project use `npm ci --legacy-peer-deps` so Firebase’s optional AsyncStorage 1.x peer does not replace Expo’s AsyncStorage 2.x.

## Repository configuration

Set these as Actions **variables** using the existing production values. Store the Firebase API key as an Actions **secret** so Actions masks it in logs. The app contains these public client settings. The unsigned build needs no Apple signing credentials.

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | Public HTTPS backend ending in `/api/v1` |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | Firebase client API key (Actions secret) |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | Existing Firebase project ID |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | Existing Firebase storage bucket |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging sender ID |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | Firebase app ID from the registered CineShelf Apple app |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google OAuth client of type iOS registered to `com.cineshelf` in that Firebase/GCP project |

Google must be enabled in Firebase Authentication. The app registers the reversed iOS client ID and uses it for the native callback. The `cineshelf` URL scheme remains registered for deep links. Firebase uses its JS SDK and public client configuration. A GoogleService-Info.plist is not needed by this integration. [Google iOS OAuth setup](https://developers.google.com/identity/sign-in/ios/start-integrating?ver=swift)

Use the upgraded API for guest authorization, recommendation schema validation, and the metadata endpoint used by iOS builds without TMDb keys. An older Render deployment may need a separately approved redeploy. Keep OpenRouter, Firebase service-account, and TMDb credentials on the backend. Rotate any active TMDb values exposed by the earlier audit and update the backend configuration through its secret settings.

## Artifact and installation

The artifact contains the unsigned IPA, SHA-256 checksum and verification report. Use the authorized signing flow with a certificate and provisioning profile valid for your iPhone. The IPA requires signing before installation. To test upgrading, use signing compatible with the currently installed build’s application identifier and team, keep `com.cineshelf`, and increment the build number where the installation channel requires it. Leave the existing app installed. If the install reports a signing or identity mismatch, stop and capture that error.

The build checks the device architecture, version, bundle ID, Hermes bundle and framework, compiled assets, fonts, privacy manifest, deep-link schemes and background scheduler configuration. The pod lock is checked for SQLite, Glass Effect, Background Task, Task Manager, Reanimated, Worklets and Hermes. The minimum iOS version is reported from the compiled bundle. UIKit Glass requires iOS 26 on a supported device, with the existing fallback on older supported versions.

## iPhone 14 Pro checklist

- Launch with Metro off. Test once on a clean install and again as an in-place upgrade with a populated legacy watchlist.
- Check Google cancellation and successful sign-in, guest entry, account isolation and signed-out recovery.
- Verify SQLite migration, add/remove, drag ordering, process kill and restart. Make offline changes, reconnect and confirm they sync.
- Search with the keyboard, open movie and TV details, and test AI recommendations on Wi-Fi and cellular. Interrupt a request, reopen Discover and check recovery.
- On iOS 26 check native glass and Reduced Transparency. Switch each appearance mode and restart. Exercise tab, drawer, back and drag gestures.
- Background and foreground during sync. Confirm queued state is retained even if iOS defers the task. Compare memory, scrolling and battery under equivalent conditions where device diagnostics are available.

For an issue, capture the build number, iOS version, timestamp, steps, network state and a redacted screen recording. Export the matching app crash report from **Settings → Privacy & Security → Analytics & Improvements → Analytics Data** when available. For install failures, retain the signing tool’s error and check the IPA against the published checksum.

## Preflight status

Expo remains on SDK 54. Expo Doctor passed all 18 checks after aligning the patch versions. Both deterministic suites passed, as did lint, TypeScript, workflow YAML parsing and shell syntax validation. Local Expo introspection confirmed `com.cineshelf`, version 1.0.0 (1), both configured URL schemes and background-task registration. Expo and React Native specify a 15.1 iOS deployment floor. The macOS build reports the app's actual compiled minimum.

The configured HTTPS backend returned HTTP 200 from its health endpoint. Its recommendation validation and unsupported metadata responses did not match the upgraded API. The downloaded Apple configuration confirms Firebase project `cineshelf-a4a31`, bundle identifier `com.cineshelf`, and the matching Google OAuth callback. The working tree’s local JS configuration and Android Firebase file point to a different Firebase project. This iOS build uses the Apple configuration. The backend must verify tokens for `cineshelf-a4a31` for authenticated requests. Firebase cloud accounts and records in other projects are separate.

## Proposed commit manifest

This build branch includes the existing upgrade plus the release preparation below.

- `app.config.js`
- `app.json`
- `app/(tabs)/_layout.tsx`
- `app/(tabs)/discover/index.tsx`
- `app/(tabs)/search/index.tsx`
- `app/(tabs)/watchlist/watchlist.tsx`
- `app/_layout.tsx`
- `app/about.tsx`
- `app/auth.tsx`
- `app/genre-picker.tsx`
- `app/profile-edit.tsx`
- `app/profile-setup.tsx`
- `app/settings.tsx`
- `components/Drawer.tsx`
- `components/ImageWithFallback.tsx`
- `components/MovieDetailsScreen.tsx`
- `components/Splash.tsx`
- `contexts/AppContext.tsx`
- `contexts/AuthContext.tsx`
- `contexts/ProfileContext.tsx`
- `contexts/ThemeContext.tsx`
- `hooks/useUserProfile.ts`
- `hooks/useWatchlist.ts`
- `package-lock.json`
- `package.json`
- `server/package.json`
- `server/src/controllers/recommendController.ts`
- `server/src/controllers/recommendationController.ts`
- `server/src/controllers/tasteController.ts`
- `server/src/index.ts`
- `server/src/routes/api.ts`
- `server/src/services/classifier.ts`
- `server/src/services/firebaseService.ts`
- `server/src/services/moderationService.ts`
- `server/src/services/taste/openRouterAdapter.ts`
- `server/src/services/taste/types.ts`
- `server/src/services/tmdbDiscover.ts`
- `server/src/services/tmdbService.ts`
- `server/tests/runner.ts`
- `services/recommendationApi.ts`
- `services/tmdb.ts`
- `.github/workflows/build-ios-ipa.yml`
- `IOS_RELEASE.md`
- `UPGRADE_CHECKPOINT.md`
- `assets/images/cinelogo.png`
- `components/GlassSurface.tsx`
- `components/NativeGlass.ios.tsx`
- `components/NativeGlass.tsx`
- `hooks/useLocalSync.ts`
- `scripts/build-ios-release.sh`
- `scripts/ios-release-env.cjs`
- `scripts/regression.test.cjs`
- `server/src/services/recommendations.ts`
- `server/src/services/requestAuth.ts`
- `services/backgroundSync.native.ts`
- `services/backgroundSync.ts`
- `services/lifecycle.ts`
- `services/localRecord.ts`
- `services/localStorage.native.ts`
- `services/localStorage.ts`
- `services/mediaIdentity.ts`
- `services/recommendations.ts`
- `services/watchlistModel.ts`
