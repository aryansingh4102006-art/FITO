import { PLAN_TEMPLATES } from '@fito/shared';
import {
  addExercises,
  addSet,
  adjustRest,
  buildLogRequest,
  cycleSetType,
  fromKg,
  incompleteSets,
  isActiveWorkout,
  liveTotals,
  moveExercise,
  parseNumber,
  placeholderFor,
  skipRest,
  startWorkout,
  toggleSetDone,
  toKg,
  updateSet,
  withPrevious,
  type ActiveWorkout,
} from '../training/workout';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const push = PLAN_TEMPLATES.ppl.days[0];

function fromPlan(unit: 'kg' | 'lb' = 'kg'): ActiveWorkout {
  return startWorkout(
    { name: 'Push', planId: 'p'.repeat(24), planDayIndex: 0, exercises: push?.exercises ?? [] },
    unit,
    NOW,
  );
}

const first = (w: ActiveWorkout) => {
  const e = w.exercises[0];
  if (!e) throw new Error('no exercise');
  return e;
};

describe('starting a workout', () => {
  it('builds every planned exercise with its sets, rest and rep target', () => {
    const w = fromPlan();
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(push?.exercises.map((e) => e.exerciseId));
    expect(first(w)).toMatchObject({
      exerciseId: 'barbell-bench-press',
      restSec: 150,
      target: { repMin: 6, repMax: 10 },
      previous: null,
    });
    expect(first(w).sets).toHaveLength(4);
    expect(w.clientId).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(isActiveWorkout(w)).toBe(true);
    expect(isActiveWorkout({ version: 2 })).toBe(false);
  });

  it('starts empty and adds library exercises with sensible defaults', () => {
    const w = addExercises(startWorkout({ name: '' }, 'kg', NOW), ['lateral-raise', 'deadlift']);
    expect(w.name).toBe('Workout');
    expect(w.exercises.map((e) => [e.exerciseId, e.restSec, e.sets.length])).toEqual(
      [
        ['lateral-raise', 60],
        ['deadlift', 120],
      ].map(([id, rest]) => [id, rest, 3]),
    );
    expect(moveExercise(w, w.exercises[1]?.key ?? '', -1).exercises[0]?.exerciseId).toBe(
      'deadlift',
    );
  });
});

describe('logging sets', () => {
  it('ticks a set using last time’s numbers and starts the rest timer', () => {
    let w = withPrevious(fromPlan(), [
      {
        exerciseId: 'barbell-bench-press',
        sets: [
          { type: 'warmup', weightKg: 40, reps: 10 },
          { type: 'working', weightKg: 80, reps: 8 },
        ],
      },
    ]);
    const e = first(w);
    expect(placeholderFor(e, 0, 'kg')).toEqual({ weight: '80', reps: '8' }); // warm-ups skipped
    const r = toggleSetDone(w, e.key, e.sets[0]?.key ?? '', NOW.getTime());
    expect(r.error).toBeNull();
    w = r.workout;
    expect(first(w).sets[0]).toMatchObject({ weight: '80', reps: '8', done: true });
    expect(w.rest).toEqual({ endsAt: NOW.getTime() + 150_000, totalSec: 150 });
    expect(liveTotals(w)).toEqual({ volumeKg: 640, sets: 1 });
    expect(incompleteSets(w)).toBe(w.exercises.reduce((n, x) => n + x.sets.length, 0) - 1);

    // Untick, then rest controls.
    expect(
      toggleSetDone(w, e.key, e.sets[0]?.key ?? '', 0).workout.exercises[0]?.sets[0]?.done,
    ).toBe(false);
    expect(adjustRest(w, 15, NOW.getTime())?.rest?.endsAt).toBe(NOW.getTime() + 165_000);
    expect(adjustRest(w, -200, NOW.getTime()).rest).toBeNull();
    expect(skipRest(w).rest).toBeNull();
  });

  it('falls back to the plan’s rep target, and refuses a set without a weight', () => {
    const w = fromPlan();
    const e = first(w);
    const key = e.sets[0]?.key ?? '';
    const noWeight = toggleSetDone(w, e.key, key, 0);
    expect(noWeight.error).toBe('Enter the weight in kg.');
    expect(noWeight.workout).toBe(w);
    const typed = updateSet(w, e.key, key, { weight: '82,5' });
    const ok = toggleSetDone(typed, e.key, key, 0);
    expect(ok.error).toBeNull();
    expect(ok.workout.exercises[0]?.sets[0]).toMatchObject({ weight: '82,5', reps: '6' });
  });

  it('allows bodyweight sets without added weight', () => {
    const w = addExercises(startWorkout({ name: 'Pull' }, 'kg', NOW), ['pull-up']);
    const e = first(w);
    const typed = updateSet(w, e.key, e.sets[0]?.key ?? '', { reps: '10' });
    const r = toggleSetDone(typed, e.key, e.sets[0]?.key ?? '', 0);
    expect(r.error).toBeNull();
    expect(r.workout.exercises[0]?.sets[0]).toMatchObject({ weight: '0', reps: '10', done: true });
  });

  it.each([
    ['0', 'Enter reps as a whole number from 1 to 100.'],
    ['8.5', 'Enter reps as a whole number from 1 to 100.'],
    ['abc', 'Enter reps as a whole number from 1 to 100.'],
  ])('rejects %s reps', (reps, message) => {
    const w = fromPlan();
    const e = first(w);
    const typed = updateSet(w, e.key, e.sets[0]?.key ?? '', { weight: '60', reps });
    expect(toggleSetDone(typed, e.key, e.sets[0]?.key ?? '', 0).error).toBe(message);
  });

  it('copies the last set when adding one and cycles set types', () => {
    let w = fromPlan();
    const e = first(w);
    w = updateSet(w, e.key, e.sets.at(-1)?.key ?? '', { weight: '70', reps: '9' });
    w = addSet(w, e.key);
    expect(first(w).sets.at(-1)).toMatchObject({ weight: '70', reps: '9', done: false });
    const key = first(w).sets[0]?.key ?? '';
    const types = [1, 2, 3, 4].map(() => {
      w = cycleSetType(w, e.key, key);
      return first(w).sets[0]?.type;
    });
    expect(types).toEqual(['warmup', 'drop', 'failure', 'working']);
  });
});

describe('finishing', () => {
  it('uploads only ticked sets, in kg', () => {
    let w = fromPlan('lb');
    const e = first(w);
    w = updateSet(w, e.key, e.sets[0]?.key ?? '', { weight: '135', reps: '8' });
    w = toggleSetDone(w, e.key, e.sets[0]?.key ?? '', 0).workout;
    const built = buildLogRequest(w, new Date(NOW.getTime() + 45 * 60_000));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.request).toEqual({
      clientId: w.clientId,
      name: 'Push',
      planId: 'p'.repeat(24),
      planDayIndex: 0,
      startedAt: NOW.toISOString(),
      endedAt: '2026-12-20T10:45:00.000Z',
      exercises: [
        {
          exerciseId: 'barbell-bench-press',
          sets: [{ type: 'working', weightKg: 61.23, reps: 8 }],
        },
      ],
    });
  });

  it('needs at least one ticked set and caps a workout left open at 8 hours', () => {
    const w = fromPlan();
    expect(buildLogRequest(w, NOW)).toEqual({
      ok: false,
      message: 'Tick off at least one set before finishing.',
    });
    const e = first(w);
    const done = toggleSetDone(
      updateSet(w, e.key, e.sets[0]?.key ?? '', { weight: '60' }),
      e.key,
      e.sets[0]?.key ?? '',
      0,
    ).workout;
    const built = buildLogRequest(done, new Date(NOW.getTime() + 20 * 3600_000));
    expect(built.ok && built.request.endedAt).toBe('2026-12-20T18:00:00.000Z');
  });
});

describe('numbers and units', () => {
  it('parses typed numbers', () => {
    expect(parseNumber('80')).toBe(80);
    expect(parseNumber(' 82.5 ')).toBe(82.5);
    expect(parseNumber('82,5')).toBe(82.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('-5')).toBeNull();
    expect(parseNumber('1e3')).toBeNull();
  });

  it('converts between kg and lb', () => {
    expect(toKg(225, 'lb')).toBe(102.06);
    expect(fromKg(102.06, 'lb')).toBe(225);
    expect(toKg(100, 'kg')).toBe(100);
  });
});
