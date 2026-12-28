import { localStorage } from './localStorage';

const writes = new Map<string, Promise<unknown>>();

/** A record's data and outbox are committed in a single storage operation. */
export function updateLocalRecord<T>(
    key: string,
    initialize: () => Promise<T>,
    update: (record: T) => T | Promise<T>,
): Promise<T> {
    const previous = writes.get(key) ?? Promise.resolve();
    const task = previous.catch(() => {}).then(async () => {
        const stored = await localStorage.getItem(key);
        const current: T = stored === null ? await initialize() : JSON.parse(stored);
        const next = await update(current);
        if (stored === null || next !== current) {
            await localStorage.setItem(key, JSON.stringify(next));
        }
        return next;
    });
    writes.set(key, task);
    const cleanup = () => {
        if (writes.get(key) === task) writes.delete(key);
    };
    void task.then(cleanup, cleanup);
    return task;
}
