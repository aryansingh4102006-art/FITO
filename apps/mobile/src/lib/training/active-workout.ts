/**
 * The workout in progress and finished workouts waiting to upload, per signed-in account.
 *
 * Every change is saved to the phone, so closing the app or losing signal mid-workout loses
 * nothing. Finishing uploads the workout; if the phone is offline it is kept in a queue and sent
 * later (the clientId makes a repeated upload safe). Signing out keeps the files for that account,
 * and another account never sees them. Deleting the account removes them (`forgetAccount`).
 */
import type { LogWorkoutRequest, WorkoutSession } from '@fito/shared';
import { useSyncExternalStore } from 'react';
import { ApiClientError } from '../api/client';
import { describeError } from '../api/errors';
import { session, type SessionState } from '../auth/session';
import { trainingApi, type TrainingApi } from './api';
import { keys, trainingCache } from './cache';
import { createFileStorage, type JsonStorage } from './storage';
import {
  buildLogRequest,
  isActiveWorkout,
  startWorkout,
  withPrevious,
  type ActiveWorkout,
  type StartInput,
  type WeightUnit,
} from './workout';

export interface PendingWorkout {
  request: LogWorkoutRequest;
  /** Why the last upload failed, when the server refused it (not when offline). */
  error: string | null;
}

export interface ActiveWorkoutState {
  /** `loading` while this account's saved files are read. */
  status: 'signedOut' | 'loading' | 'ready';
  active: ActiveWorkout | null;
  pending: PendingWorkout[];
  syncing: boolean;
}

export type FinishResult =
  | { status: 'saved'; session: WorkoutSession }
  | { status: 'queued'; message: string }
  | { status: 'error'; message: string };

export interface ActiveWorkoutDeps {
  storage: JsonStorage;
  api: Pick<TrainingApi, 'logWorkout' | 'lastPerformance'>;
  getSession: () => SessionState;
  subscribeSession: (listener: () => void) => () => void;
  /** Called after a workout reaches the server (refresh summaries, history). */
  onLogged?: (session: WorkoutSession) => void;
  now?: () => number;
}

const SIGNED_OUT: ActiveWorkoutState = {
  status: 'signedOut',
  active: null,
  pending: [],
  syncing: false,
};

const isPending = (v: unknown): v is PendingWorkout =>
  !!v && typeof v === 'object' && typeof (v as PendingWorkout).request?.clientId === 'string';

export function createActiveWorkoutStore(deps: ActiveWorkoutDeps) {
  const now = deps.now ?? Date.now;
  let state: ActiveWorkoutState = SIGNED_OUT;
  let ownerId: string | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();

  const emit = () => listeners.forEach((l) => l());
  const setState = (next: Partial<ActiveWorkoutState>) => {
    state = { ...state, ...next };
    emit();
  };
  const activeFile = (id: string) => `active-workout-${id}`;
  const pendingFile = (id: string) => `pending-workouts-${id}`;

  const persistActive = (active: ActiveWorkout | null) => {
    if (!ownerId) return;
    const name = activeFile(ownerId);
    void (active ? deps.storage.write(name, active) : deps.storage.remove(name)).catch(() => {
      // Storage full or unavailable: the workout stays in memory for this run.
    });
  };
  const persistPending = (pending: PendingWorkout[]) => {
    if (!ownerId) return;
    const name = pendingFile(ownerId);
    void (pending.length ? deps.storage.write(name, pending) : deps.storage.remove(name)).catch(
      () => undefined,
    );
  };

  async function restore(id: string, startedAt: number) {
    const [active, pending] = await Promise.all([
      deps.storage.read(activeFile(id)).catch(() => null),
      deps.storage.read(pendingFile(id)).catch(() => null),
    ]);
    if (startedAt !== generation) return;
    setState({
      status: 'ready',
      active: isActiveWorkout(active) ? active : null,
      pending: Array.isArray(pending) ? pending.filter(isPending) : [],
    });
    void store.syncPending();
  }

  const onSession = () => {
    const s = deps.getSession();
    const userId = s.status === 'signedIn' ? s.user.id : null;
    if (userId === ownerId) return;
    ownerId = userId;
    generation += 1;
    if (!userId) {
      state = SIGNED_OUT;
      emit();
      return;
    }
    state = { status: 'loading', active: null, pending: [], syncing: false };
    emit();
    void restore(userId, generation);
  };
  deps.subscribeSession(onSession);

  const store = {
    getState: () => state,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Starts a workout (replacing none: callers check `active` first). */
    start(input: StartInput, unit: WeightUnit): ActiveWorkout {
      const active = startWorkout(input, unit, new Date(now()));
      setState({ active });
      persistActive(active);
      void store.loadPrevious();
      return active;
    },

    /** Applies a change to the workout in progress and saves it. */
    update(change: (w: ActiveWorkout) => ActiveWorkout): void {
      if (!state.active) return;
      const active = change(state.active);
      if (active === state.active) return;
      setState({ active });
      persistActive(active);
    },

    /** Fetches last time's sets for exercises that have none. Fails quietly when offline. */
    async loadPrevious(): Promise<void> {
      const startedFor = state.active?.clientId;
      const ids = [
        ...new Set(
          state.active?.exercises.filter((e) => e.previous === null).map((e) => e.exerciseId) ?? [],
        ),
      ];
      if (!startedFor || ids.length === 0) return;
      try {
        const { items } = await deps.api.lastPerformance(ids);
        if (state.active?.clientId === startedFor) store.update((w) => withPrevious(w, items));
      } catch {
        // Previous numbers are a convenience; the workout works without them.
      }
    },

    discard(): void {
      setState({ active: null });
      persistActive(null);
    },

    /** Uploads the workout. Offline: queues it and clears the draft. Refused: keeps the draft. */
    async finish(): Promise<FinishResult> {
      const active = state.active;
      if (!active) return { status: 'error', message: 'There is no workout in progress.' };
      const built = buildLogRequest(active, new Date(now()));
      if (!built.ok) return { status: 'error', message: built.message };
      const startedAt = generation;
      try {
        const logged = await deps.api.logWorkout(built.request);
        if (startedAt !== generation) return { status: 'saved', session: logged };
        store.discard();
        deps.onLogged?.(logged);
        return { status: 'saved', session: logged };
      } catch (error) {
        if (startedAt !== generation) return { status: 'error', message: describeError(error) };
        if (
          error instanceof ApiClientError &&
          (error.isConnectivity || error.code === 'RATE_LIMITED' || (error.status ?? 0) >= 500)
        ) {
          const pending = [
            ...state.pending.filter((p) => p.request.clientId !== active.clientId),
            { request: built.request, error: null },
          ];
          setState({ pending, active: null });
          persistPending(pending);
          persistActive(null);
          return {
            status: 'queued',
            message: "Saved on this phone. It uploads as soon as you're back online.",
          };
        }
        return { status: 'error', message: describeError(error) };
      }
    },

    /** Uploads queued workouts, oldest first. Stops at the first connectivity failure. */
    async syncPending(): Promise<void> {
      if (state.syncing || state.pending.length === 0 || state.status !== 'ready') return;
      const startedAt = generation;
      setState({ syncing: true });
      let pending = [...state.pending];
      for (const item of [...pending]) {
        try {
          const logged = await deps.api.logWorkout(item.request);
          if (startedAt !== generation) return;
          pending = pending.filter((p) => p.request.clientId !== item.request.clientId);
          deps.onLogged?.(logged);
        } catch (error) {
          if (startedAt !== generation) return;
          if (
            error instanceof ApiClientError &&
            (error.isConnectivity || error.code === 'RATE_LIMITED' || (error.status ?? 0) >= 500)
          )
            break;
          pending = pending.map((p) =>
            p.request.clientId === item.request.clientId
              ? { ...p, error: describeError(error) }
              : p,
          );
        }
      }
      setState({ pending, syncing: false });
      persistPending(pending);
    },

    /** Drops a queued workout the server will not accept. */
    discardPending(clientId: string): void {
      const pending = state.pending.filter((p) => p.request.clientId !== clientId);
      setState({ pending });
      persistPending(pending);
    },

    /**
     * Deletes the saved files of one account (the workout in progress and the upload queue), after
     * that account was deleted. Only that account's two files are touched, and missing files are
     * fine. Refused while the account is still signed in here, so no save can land afterwards:
     * signing out first stops every save for it, and saves already queued run before the deletes.
     */
    async forgetAccount(userId: string): Promise<void> {
      if (userId === ownerId) throw new Error('Sign the account out before forgetting it.');
      await Promise.all([
        deps.storage.remove(activeFile(userId)),
        deps.storage.remove(pendingFile(userId)),
      ]);
    },
  };

  onSession();
  return store;
}

export type ActiveWorkoutStore = ReturnType<typeof createActiveWorkoutStore>;

/** Workouts on this phone that the server does not have yet. */
export type UnsyncedWorkouts =
  /** This account's files are still being read: the answer is not known yet. */
  | { status: 'checking' }
  | {
      status: 'known';
      /** A workout started and not finished. */
      inProgress: boolean;
      /** Finished workouts waiting to upload, including ones the server refused. */
      queued: number;
      total: number;
    };

export function unsyncedWorkouts(state: ActiveWorkoutState): UnsyncedWorkouts {
  if (state.status === 'loading') return { status: 'checking' };
  const inProgress = state.active !== null;
  const queued = state.pending.length;
  return { status: 'known', inProgress, queued, total: queued + (inProgress ? 1 : 0) };
}

/** After a workout is stored: refresh the summary in place and forget stale history and progress. */
function refreshAfterLog(logged: WorkoutSession) {
  trainingCache.put(keys.workout(logged.id), logged);
  trainingCache.invalidate(keys.history);
  trainingCache.invalidate('progress:');
  void trainingCache.load(keys.summary, () => trainingApi.summary());
}

export const activeWorkoutStore: ActiveWorkoutStore = createActiveWorkoutStore({
  storage: createFileStorage(),
  api: trainingApi,
  getSession: session.getState,
  subscribeSession: session.subscribe,
  onLogged: refreshAfterLog,
});

export function useStoreState(store: ActiveWorkoutStore): ActiveWorkoutState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function useActiveWorkout(): ActiveWorkoutState {
  return useStoreState(activeWorkoutStore);
}
