/**
 * A small keyed cache for workout data (summary, plans, workouts, exercise progress). Screens
 * share one copy of each response, refresh it in place, and see a distinct offline state.
 * Everything is dropped when the signed-in account changes, so one person's training never shows
 * for another.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { ApiClientError } from '../api/client';
import { describeError } from '../api/errors';
import { session, type SessionState } from '../auth/session';

export type QueryState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T; refreshing: boolean }
  | { status: 'error'; message: string; offline: boolean };

const IDLE: QueryState<never> = { status: 'idle' };

export interface QueryCacheDeps {
  getSession: () => SessionState;
  subscribeSession: (listener: () => void) => () => void;
}

export function createQueryCache(deps: QueryCacheDeps) {
  let entries = new Map<string, QueryState<unknown>>();
  const inFlight = new Map<string, Promise<void>>();
  let ownerId: string | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();

  const emit = () => listeners.forEach((l) => l());
  const set = (key: string, next: QueryState<unknown>) => {
    entries = new Map(entries).set(key, next);
    emit();
  };

  deps.subscribeSession(() => {
    const s = deps.getSession();
    const userId = s.status === 'signedIn' ? s.user.id : null;
    if (userId === ownerId) return;
    ownerId = userId;
    generation += 1;
    inFlight.clear();
    if (entries.size > 0) {
      entries = new Map();
      emit();
    }
  });

  const cache = {
    get: <T>(key: string): QueryState<T> => (entries.get(key) as QueryState<T>) ?? IDLE,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Fetches `key`, keeping the last value visible while refreshing. Never throws. */
    load<T>(key: string, loader: () => Promise<T>): Promise<void> {
      const running = inFlight.get(key);
      if (running) return running;
      const startedAt = generation;
      const current = entries.get(key);
      set(
        key,
        current?.status === 'ready' ? { ...current, refreshing: true } : { status: 'loading' },
      );
      const task = Promise.resolve()
        .then(loader)
        .then((data) => {
          if (startedAt === generation) set(key, { status: 'ready', data, refreshing: false });
        })
        .catch((error: unknown) => {
          if (startedAt !== generation) return;
          const latest = entries.get(key);
          set(
            key,
            latest?.status === 'ready'
              ? { ...latest, refreshing: false }
              : {
                  status: 'error',
                  message: describeError(error),
                  offline: error instanceof ApiClientError && error.isConnectivity,
                },
          );
        })
        .finally(() => {
          if (inFlight.get(key) === task) inFlight.delete(key);
        });
      inFlight.set(key, task);
      return task;
    },

    /** Stores a value returned by a write (e.g. a saved plan). */
    put<T>(key: string, data: T): void {
      set(key, { status: 'ready', data, refreshing: false });
    },

    /** Forgets every key starting with `prefix`, so the next visit fetches it again. */
    invalidate(prefix: string): void {
      const next = new Map([...entries].filter(([k]) => !k.startsWith(prefix)));
      if (next.size !== entries.size) {
        entries = next;
        emit();
      }
    },
  };
  return cache;
}

export type QueryCache = ReturnType<typeof createQueryCache>;

export const trainingCache: QueryCache = createQueryCache({
  getSession: session.getState,
  subscribeSession: session.subscribe,
});

/** Cache keys, so every screen names the same data the same way. */
export const keys = {
  summary: 'summary',
  plans: 'plans',
  plan: (id: string) => `plan:${id}`,
  history: 'history',
  workout: (id: string) => `workout:${id}`,
  progress: (exerciseId: string) => `progress:${exerciseId}`,
};

/**
 * Subscribes to one cached query and loads it on mount when nothing is cached yet. `reload`
 * refetches (screens call it on focus). Pass `enabled: false` to skip loading (e.g. signed out).
 */
export function useQuery<T>(
  key: string,
  loader: () => Promise<T>,
  { enabled = true, cache = trainingCache }: { enabled?: boolean; cache?: QueryCache } = {},
): { state: QueryState<T>; reload: () => Promise<void> } {
  const state = useSyncExternalStore(
    cache.subscribe,
    () => cache.get<T>(key),
    () => cache.get<T>(key),
  );
  const reload = useCallback(
    () => (enabled ? cache.load(key, loader) : Promise.resolve()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the loader is identified by its key
    [key, enabled, cache],
  );
  useEffect(() => {
    if (enabled && cache.get(key).status === 'idle') void cache.load(key, loader);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per key
  }, [key, enabled, cache]);
  return { state, reload };
}
