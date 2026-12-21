import type { LastPerformance, LogWorkoutRequest, WorkoutSession } from '@fito/shared';
import { ApiClientError } from '../api/client';
import type { SessionState } from '../auth/session';
import { createActiveWorkoutStore, type ActiveWorkoutDeps } from '../training/active-workout';
import { createMemoryStorage } from '../training/storage';
import { toggleSetDone, updateSet } from '../training/workout';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);

function fakeSession(userId: string | null) {
  let state = (
    userId ? { status: 'signedIn', user: { id: userId } } : { status: 'signedOut' }
  ) as SessionState;
  const listeners = new Set<() => void>();
  return {
    getSession: () => state,
    subscribeSession: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    switchTo(id: string | null) {
      state = (id ? { status: 'signedIn', user: { id } } : { status: 'signedOut' }) as SessionState;
      listeners.forEach((l) => l());
    },
  };
}

const logged = (req: LogWorkoutRequest): WorkoutSession => ({
  id: 'c'.repeat(24),
  name: req.name,
  planId: null,
  planDayIndex: null,
  localDate: '2026-12-20',
  startedAt: req.startedAt,
  endedAt: req.endedAt,
  durationSec: 600,
  notes: null,
  exercises: [],
  totalVolumeKg: 0,
  totalSets: 1,
  totalReps: 5,
  prs: [],
});

function setup(userId: string | null = A, storage = createMemoryStorage()) {
  const session = fakeSession(userId);
  const logWorkout = jest.fn(async (req: LogWorkoutRequest) => logged(req));
  const lastPerformance = jest.fn(async (): Promise<LastPerformance> => ({ items: [] }));
  const onLogged = jest.fn();
  const deps: ActiveWorkoutDeps = {
    storage,
    api: { logWorkout, lastPerformance },
    getSession: session.getSession,
    subscribeSession: session.subscribeSession,
    onLogged,
    now: () => new Date('2026-12-20T10:00:00.000Z').getTime(),
  };
  const store = createActiveWorkoutStore(deps);
  return { store, session, storage, logWorkout, lastPerformance, onLogged };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

/** Starts a bench workout with one ticked set of 60 × 5. */
async function startAndTick(store: ReturnType<typeof setup>['store']) {
  await settle();
  const w = store.start(
    {
      name: 'Bench day',
      exercises: [
        { exerciseId: 'barbell-bench-press', sets: 2, repMin: 5, repMax: 5, restSec: 90 },
      ],
    },
    'kg',
  );
  const e = w.exercises[0];
  const s = e?.sets[0];
  if (!e || !s) throw new Error('no set');
  store.update(
    (x) => toggleSetDone(updateSet(x, e.key, s.key, { weight: '60' }), e.key, s.key, 0).workout,
  );
  return w;
}

describe('active workout store', () => {
  beforeEach(() => jest.useRealTimers());

  it('saves every change and restores the workout after the app restarts', async () => {
    const { store, storage } = setup();
    const w = await startAndTick(store);
    await settle();
    expect(storage.data.has(`active-workout-${A}`)).toBe(true);

    const reopened = setup(A, storage).store;
    await settle();
    expect(reopened.getState().status).toBe('ready');
    expect(reopened.getState().active?.clientId).toBe(w.clientId);
    expect(reopened.getState().active?.exercises[0]?.sets[0]).toMatchObject({
      weight: '60',
      reps: '5',
      done: true,
    });
  });

  it('loads last time’s sets for the exercises', async () => {
    const t = setup();
    t.lastPerformance.mockResolvedValueOnce({
      items: [
        {
          exerciseId: 'barbell-bench-press',
          localDate: '2026-12-18',
          sets: [{ type: 'working', weightKg: 57.5, reps: 5 }],
        },
      ],
    });
    await startAndTick(t.store);
    await settle();
    expect(t.lastPerformance).toHaveBeenCalledWith(['barbell-bench-press']);
    expect(t.store.getState().active?.exercises[0]?.previous).toEqual([
      { type: 'working', weightKg: 57.5, reps: 5 },
    ]);
  });

  it('uploads on finish, clears the draft and reports the saved workout', async () => {
    const t = setup();
    await startAndTick(t.store);
    const result = await t.store.finish();
    expect(result.status).toBe('saved');
    expect(t.logWorkout).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Bench day',
        exercises: [
          { exerciseId: 'barbell-bench-press', sets: [{ type: 'working', weightKg: 60, reps: 5 }] },
        ],
      }),
    );
    expect(t.store.getState().active).toBeNull();
    expect(t.onLogged).toHaveBeenCalledTimes(1);
    await settle();
    expect(t.storage.data.has(`active-workout-${A}`)).toBe(false);
  });

  it('queues the workout when offline and uploads it later with the same id', async () => {
    const t = setup();
    const w = await startAndTick(t.store);
    t.logWorkout.mockRejectedValueOnce(new ApiClientError('NETWORK_ERROR', 'No connection.'));
    const result = await t.store.finish();
    expect(result).toEqual({
      status: 'queued',
      message: "Saved on this phone. It uploads as soon as you're back online.",
    });
    expect(t.store.getState().active).toBeNull();
    expect(t.store.getState().pending.map((p) => p.request.clientId)).toEqual([w.clientId]);
    await settle();
    expect(t.storage.data.has(`pending-workouts-${A}`)).toBe(true);

    // Still offline: nothing changes.
    t.logWorkout.mockRejectedValueOnce(new ApiClientError('TIMEOUT', 'Timed out.'));
    await t.store.syncPending();
    expect(t.store.getState().pending).toHaveLength(1);

    await t.store.syncPending();
    expect(t.logWorkout).toHaveBeenLastCalledWith(
      expect.objectContaining({ clientId: w.clientId }),
    );
    expect(t.store.getState().pending).toEqual([]);
    expect(t.onLogged).toHaveBeenCalledTimes(1);
  });

  it('keeps the draft when the server refuses it, with the reason', async () => {
    const t = setup();
    await startAndTick(t.store);
    t.logWorkout.mockRejectedValueOnce(
      new ApiClientError('VALIDATION_ERROR', 'The workout ends in the future.', 400),
    );
    expect(await t.store.finish()).toEqual({
      status: 'error',
      message: 'The workout ends in the future.',
    });
    expect(t.store.getState().active).not.toBeNull();
  });

  it('refuses to finish without a ticked set', async () => {
    const t = setup();
    await settle();
    t.store.start({ name: 'Empty' }, 'kg');
    expect(await t.store.finish()).toEqual({
      status: 'error',
      message: 'Tick off at least one set before finishing.',
    });
    expect(t.logWorkout).not.toHaveBeenCalled();
  });

  it('never shows one account’s workout to another, and restores it for its owner', async () => {
    const t = setup(A);
    const w = await startAndTick(t.store);
    await settle();
    t.session.switchTo(B);
    await settle();
    expect(t.store.getState()).toMatchObject({ status: 'ready', active: null, pending: [] });
    t.session.switchTo(null);
    expect(t.store.getState().status).toBe('signedOut');
    t.session.switchTo(A);
    await settle();
    expect(t.store.getState().active?.clientId).toBe(w.clientId);
  });

  it('ignores unreadable saved files', async () => {
    const storage = createMemoryStorage({
      [`active-workout-${A}`]: { version: 9 },
      [`pending-workouts-${A}`]: [{ nope: 1 }],
    });
    const t = setup(A, storage);
    await settle();
    expect(t.store.getState()).toMatchObject({ status: 'ready', active: null, pending: [] });
  });
});
