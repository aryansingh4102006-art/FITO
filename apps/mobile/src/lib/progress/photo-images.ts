/**
 * Decrypted progress photos, held in memory only (never written to disk) as data URIs, so the
 * timeline does not download the same picture twice. A small least-recently-used cap keeps memory
 * bounded, and everything is dropped when the signed-in account changes.
 */
import type { PhotoVariant } from '@fito/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { describeError } from '../api/errors';
import { session, type SessionState } from '../auth/session';
import { progressApi, type ProgressApi } from './api';

export type PhotoImageState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; uri: string }
  | { status: 'error'; message: string };

const IDLE: PhotoImageState = { status: 'idle' };
const LIMITS: Record<PhotoVariant, number> = { thumb: 90, full: 6 };

export interface PhotoImageDeps {
  api: Pick<ProgressApi, 'photoImage'>;
  getSession: () => SessionState;
  subscribeSession: (listener: () => void) => () => void;
}

export function createPhotoImageStore(deps: PhotoImageDeps) {
  let entries = new Map<string, PhotoImageState>();
  const inFlight = new Map<string, Promise<void>>();
  let ownerId: string | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();
  const keyOf = (id: string, variant: PhotoVariant) => `${variant}:${id}`;

  const emit = () => listeners.forEach((l) => l());
  const set = (key: string, next: PhotoImageState) => {
    const copy = new Map(entries);
    copy.delete(key); // re-insert so the newest is last (LRU order)
    copy.set(key, next);
    const variant = key.split(':')[0] as PhotoVariant;
    const ofVariant = [...copy.keys()].filter((k) => k.startsWith(`${variant}:`));
    for (const old of ofVariant.slice(0, Math.max(0, ofVariant.length - LIMITS[variant])))
      copy.delete(old);
    entries = copy;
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

  return {
    get: (id: string, variant: PhotoVariant): PhotoImageState =>
      entries.get(keyOf(id, variant)) ?? IDLE,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    load(id: string, variant: PhotoVariant): Promise<void> {
      const key = keyOf(id, variant);
      const running = inFlight.get(key);
      if (running) return running;
      if (entries.get(key)?.status === 'ready') return Promise.resolve();
      const startedAt = generation;
      set(key, { status: 'loading' });
      const task = deps.api
        .photoImage(id, variant)
        .then((image) => {
          if (startedAt === generation)
            set(key, { status: 'ready', uri: `data:${image.mimeType};base64,${image.data}` });
        })
        .catch((error: unknown) => {
          if (startedAt === generation)
            set(key, { status: 'error', message: describeError(error) });
        })
        .finally(() => {
          if (inFlight.get(key) === task) inFlight.delete(key);
        });
      inFlight.set(key, task);
      return task;
    },

    /** Forgets a deleted photo. */
    forget(id: string): void {
      const next = new Map([...entries].filter(([k]) => !k.endsWith(`:${id}`)));
      if (next.size !== entries.size) {
        entries = next;
        emit();
      }
    },

    /** Drops everything (consent withdrawn). */
    clear(): void {
      if (entries.size === 0) return;
      entries = new Map();
      emit();
    },
  };
}

export type PhotoImageStore = ReturnType<typeof createPhotoImageStore>;

export const photoImages: PhotoImageStore = createPhotoImageStore({
  api: progressApi,
  getSession: session.getState,
  subscribeSession: session.subscribe,
});

/** The image for one photo, loading it on first use. */
export function usePhotoImage(
  id: string,
  variant: PhotoVariant,
  store: PhotoImageStore = photoImages,
): { state: PhotoImageState; retry: () => void } {
  const state = useSyncExternalStore(
    store.subscribe,
    () => store.get(id, variant),
    () => store.get(id, variant),
  );
  useEffect(() => {
    if (store.get(id, variant).status === 'idle') void store.load(id, variant);
  }, [id, variant, store]);
  return { state, retry: () => void store.load(id, variant) };
}
