# CineShelf upgrade checkpoint

Baseline `69394c0a0ec36a49a2faaeaedc318295b4024d81` had a clean worktree. The app identifiers, signing settings and Firestore rules are unchanged. No commits, deployment or production Firestore tests were performed.

- Watchlist and profile use SQLite on native and AsyncStorage on web. Each account record commits data and its outbox together. A single watchlist provider owns the cloud subscription. Movie and TV keys are distinct, and sync operation IDs allow bounded replay deduplication. Legacy guest/theme storage remains available. Canonical Firestore rows and tombstones take precedence over legacy rows of the same identity. Settings supports watchlist export, validated additive restore and an explicit guest-watchlist merge.
- Taste setup and Discover share a preference-keyed recommendation coordinator with cached results, request cancellation and persistent retry intent. The backend validates requests and AI output, checks title ambiguity and credits against TMDb, preserves language constraints and has a deterministic fallback. Legacy recommendation endpoints remain available.
- Discover and Watchlist are virtualized. Native drag uses the existing draggable list. Artwork uses expo-image, and search/details cancel superseded requests. Glass, reduced motion and the four existing themes are available from Settings. Foreground work resumes on app activation. Expo schedules authenticated outbox sync where the OS permits it.
- Added expo-sqlite, expo-glass-effect, expo-background-task and expo-task-manager. The existing logo was converted to PNG for the Expo icon configuration. Lockfiles include the new dependencies.
- Verified 7 client tests, 8 server tests, lint, TypeScript, backend build and Android/iOS/web Expo exports. Expo Doctor passed 17 of 18 checks and still reports existing Expo patch and navigation version drift.
- Release-like Edge smoke tests used isolated fixtures. They covered Discover, a 150-title watchlist, reorder, deletion across reload, drawer navigation, appearance persistence and keyboard search. Seven watchlist rows were mounted at the initial viewport. Local HTTP smoke tests covered health, invalid-token rejection, schema validation and moderation confirmation.
- ADB ran and found no device. Native runtime, FPS, memory, battery, OS task execution, live provider quality and Firestore emulator interoperability remain unverified. Recommendation requests resume on the client. The backend has no durable distributed job queue. Backup and restore cover the watchlist.

## Local commands

Use `npm.cmd ci` and `npm.cmd --prefix server ci` on Windows. Run `npm.cmd --prefix server run dev` in one terminal and `npx.cmd expo start --web` in another. For a new native development build use `npx.cmd expo run:android`, or `npx expo run:ios` on macOS. UIKit Liquid Glass requires a supported iOS 26 device and build toolchain.

Run `npm.cmd test`, `npm.cmd --prefix server test`, `npm.cmd run lint`, `npx.cmd tsc --noEmit` and `npm.cmd --prefix server run build`. The optional credentialed suite is `npm.cmd --prefix server run test:live`.

To release later, build and deploy the updated backend using the existing Render configuration and provision its existing Firebase, TMDb and OpenRouter settings. Point the app at that API with `EXPO_PUBLIC_API_BASE_URL` and build fresh native binaries so they include the new Expo modules.
