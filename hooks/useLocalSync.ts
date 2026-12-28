import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { updateLocalRecord } from '../services/localRecord';
import { onAppActive } from '../services/lifecycle';

export type SyncStatus = 'loading' | 'local' | 'synced' | 'pending' | 'error';
type Entry<P> = { id: string; patch: P };
type RecordState<T, P> = { base: T; pending: Entry<P>[]; cloudSeen: boolean };

export interface Resource<T, P> {
    name: string;
    empty: T;
    migrate: (uid: string) => Promise<T>;
    apply: (base: T, patch: P) => T;
    compact: (older: P, newer: P) => P;
    hasData: (base: T) => boolean;
    subscribe: (uid: string, accept: (base: T) => void, onError: () => void) => () => void;
    send: (uid: string, patch: P, operationId: string) => Promise<P>;
}

const workers = new Map<string, Promise<void>>();
const recordKey = (name: string, uid: string) => `@cineshelf/v1/${name}/${uid}`;

function updateResource<T, P>(uid: string, resource: Resource<T, P>, fn: (state: RecordState<T, P>) => RecordState<T, P>) {
    return updateLocalRecord(recordKey(resource.name, uid), async () => ({
        base: await resource.migrate(uid), pending: [], cloudSeen: false,
    }), fn);
}

export function drainOutbox<T, P>(
    uid: string, resource: Resource<T, P>, canContinue: () => boolean,
    publish?: (state: RecordState<T, P>) => void,
) {
    const key = recordKey(resource.name, uid);
    const existing = workers.get(key);
    if (existing) return existing;
    const task = (async () => {
        let state = await updateResource(uid, resource, current => current);
        publish?.(state);
        while (canContinue() && state.pending.length) {
            const entry = state.pending[0];
            const confirmed = await resource.send(uid, entry.patch, entry.id);
            state = await updateResource(uid, resource, current => ({
                ...current,
                base: resource.apply(current.base, confirmed),
                pending: current.pending.filter(operation => operation.id !== entry.id),
                cloudSeen: true,
            }));
            publish?.(state);
        }
    })();
    workers.set(key, task);
    const release = () => { if (workers.get(key) === task) workers.delete(key); };
    void task.then(release, release);
    return task;
}

export function useLocalSync<T, P>(uid: string | undefined, resource: Resource<T, P>) {
    const key = uid ? recordKey(resource.name, uid) : undefined;
    const guest = !!uid?.startsWith('guest_');
    const [view, setView] = useState<{ key: string; data: T; status: SyncStatus }>();
    const active = useRef<string | undefined>(undefined);
    const wake = useRef<() => void>(() => {});
    const update = useCallback((fn: (state: RecordState<T, P>) => RecordState<T, P>) => {
        if (!key || !uid) return Promise.reject(new Error('No active account'));
        return updateResource(uid, resource, fn);
    }, [key, uid, resource]);

    const publish = useCallback((state: RecordState<T, P>) => {
        if (!key || active.current !== key) return;
        const data = state.pending.reduce((base, entry) => resource.apply(base, entry.patch), state.base);
        setView({ key, data, status: guest ? 'local' : state.pending.length ? 'pending' : state.cloudSeen ? 'synced' : 'local' });
    }, [key, guest, resource]);

    useEffect(() => {
        if (!key || !uid) return;
        active.current = key;
        let disposed = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let failures = 0;
        const report = () => {
            if (!disposed) {
                setView(previous => ({ key, data: previous?.key === key ? previous.data : resource.empty, status: 'error' }));
            }
        };
        const flush = () => {
            if (disposed || guest || AppState.currentState === 'background') return;
            clearTimeout(timer);
            // A background drain may finish after this foreground starts. Re-read then.
            const existing = workers.get(key);
            if (existing) {
                void existing.then(() => { if (!disposed && workers.get(key) !== existing) flush(); }, report);
                return;
            }
            void drainOutbox(uid, resource, () => !disposed && AppState.currentState !== 'background', publish)
                .then(() => { failures = 0; }, () => {
                    report();
                    if (!disposed && AppState.currentState !== 'background') {
                        failures += 1;
                        timer = setTimeout(flush, Math.min(60_000, 1000 * 2 ** Math.min(failures, 6)));
                    }
                });
        };
        wake.current = flush;
        void update(current => current).then(state => {
            if (!disposed) {
                publish(state);
                flush();
            }
        }, report);
        const unsubscribe = guest ? undefined : resource.subscribe(uid, remote => {
            if (disposed) return;
            void update(state => {
                if (!state.cloudSeen && !resource.hasData(remote) && resource.hasData(state.base)) return state;
                return { ...state, base: remote, cloudSeen: true };
            }).then(state => {
                if (!disposed) {
                    publish(state);
                    if (state.pending.length && !workers.has(key)) flush();
                }
            }, report);
        }, report);
        const removeLifecycle = onAppActive(flush, () => clearTimeout(timer));
        return () => {
            disposed = true;
            active.current = undefined;
            wake.current = () => {};
            clearTimeout(timer);
            unsubscribe?.();
            removeLifecycle();
        };
    }, [key, uid, guest, update, publish, resource]);

    const mutate = useCallback(async (makePatch: (data: T) => P | undefined) => {
        if (!key || active.current !== key) throw new Error('Account changed');
        const state = await update(current => {
            if (active.current !== key) throw new Error('Account changed');
            const data = current.pending.reduce((base, entry) => resource.apply(base, entry.patch), current.base);
            const patch = makePatch(data);
            if (patch === undefined) return current;
            if (guest) return { ...current, base: resource.apply(data, patch) };
            const id = randomUUID();
            const pending = [...current.pending];
            // Keep the head stable while it may be in flight, coalescing later edits.
            if (pending.length > 1) {
                pending[1] = { id, patch: resource.compact(pending[1].patch, patch) };
            } else {
                pending.push({ id, patch });
            }
            return { ...current, pending };
        });
        publish(state);
        if (active.current === key) wake.current();
    }, [key, guest, update, publish, resource]);

    const current = view?.key === key ? view : undefined;
    return { data: current?.data ?? resource.empty, status: current?.status ?? (key ? 'loading' : 'local'), mutate };
}
