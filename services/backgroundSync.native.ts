import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { profileResource } from '../contexts/ProfileContext';
import { drainOutbox } from '../hooks/useLocalSync';
import { watchlistResource } from '../hooks/useWatchlist';
import { auth } from './firebase';

const taskName = 'cineshelf-account-sync-v1';

if (!TaskManager.isTaskDefined(taskName)) {
    TaskManager.defineTask(taskName, async () => {
        const expires = Date.now() + 12_000;
        try {
            await auth.authStateReady();
            const uid = auth.currentUser?.uid;
            if (uid) {
                const canContinue = () => auth.currentUser?.uid === uid && Date.now() < expires;
                const first = await drainOutbox(uid, watchlistResource, canContinue)
                    .then(() => true, () => false);
                const second = await drainOutbox(uid, profileResource, canContinue)
                    .then(() => true, () => false);
                if (!first || !second) return BackgroundTask.BackgroundTaskResult.Failed;
            }
            return BackgroundTask.BackgroundTaskResult.Success;
        } catch {
            return BackgroundTask.BackgroundTaskResult.Failed;
        }
    });
}

let registration: Promise<void> | undefined;
export function ensureBackgroundSync() {
    registration ??= (async () => {
        if (!await TaskManager.isAvailableAsync() || await TaskManager.isTaskRegisteredAsync(taskName)) return;
        if (await BackgroundTask.getStatusAsync() === BackgroundTask.BackgroundTaskStatus.Available) {
            await BackgroundTask.registerTaskAsync(taskName, { minimumInterval: 60 });
        }
    })().catch(() => { registration = undefined; });
    return registration;
}
