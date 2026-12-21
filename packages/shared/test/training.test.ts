import { describe, expect, it } from 'vitest';
import {
  detectPrs,
  estimateDayMinutes,
  EXERCISES,
  exerciseStats,
  bestsFromStats,
  getExercise,
  lastPerformanceQuerySchema,
  logWorkoutRequestSchema,
  mergeBests,
  MUSCLE_GROUPS,
  NO_BESTS,
  PLAN_TEMPLATES,
  savePlanRequestSchema,
  searchExercises,
  sessionTotals,
  type LogWorkoutRequest,
} from '../src';

describe('exercise library', () => {
  it('has unique, slug-shaped ids and complete entries', () => {
    const ids = EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(EXERCISES.length).toBeGreaterThanOrEqual(50);
    for (const e of EXERCISES) {
      expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(e.instructions.length).toBeGreaterThanOrEqual(3);
      expect(e.equipment.length).toBeGreaterThan(0);
      expect(e.secondary).not.toContain(e.primary);
    }
  });

  it('covers every muscle group', () => {
    for (const m of MUSCLE_GROUPS) expect(EXERCISES.some((e) => e.primary === m)).toBe(true);
  });

  it('searches names, aliases, muscles and equipment, best matches first', () => {
    expect(searchExercises({ query: 'bench' })[0]?.id).toBe('barbell-bench-press');
    expect(searchExercises({ query: 'rdl' }).map((e) => e.id)).toEqual(['romanian-deadlift']);
    expect(searchExercises({ query: 'OHP' }).map((e) => e.id)).toEqual(['overhead-press']);
    expect(
      searchExercises({ query: 'curl dumbbell' }).every((e) => e.equipment.includes('dumbbell')),
    ).toBe(true);
    expect(searchExercises({ query: 'zzz' })).toEqual([]);
  });

  it('filters by muscle (primary first) and equipment', () => {
    const chest = searchExercises({ muscle: 'triceps' });
    expect(chest[0]?.primary).toBe('triceps');
    expect(chest.some((e) => e.primary !== 'triceps')).toBe(true); // secondary matches follow
    const cable = searchExercises({ equipment: 'cable', muscle: 'biceps' });
    expect(cable[0]?.id).toBe('cable-curl');
    expect(cable.every((e) => e.equipment.includes('cable'))).toBe(true);
  });
});

describe('plan templates', () => {
  it('only use library exercises and pass server validation', () => {
    for (const t of Object.values(PLAN_TEMPLATES)) {
      for (const day of t.days)
        for (const e of day.exercises)
          expect(getExercise(e.exerciseId), e.exerciseId).toBeDefined();
      expect(
        savePlanRequestSchema.safeParse({ name: t.name, split: t.split, days: t.days }).success,
      ).toBe(true);
    }
  });

  it('estimates a plausible session length', () => {
    const push = PLAN_TEMPLATES.ppl.days[0]?.exercises ?? [];
    const minutes = estimateDayMinutes(push);
    expect(minutes).toBeGreaterThanOrEqual(45);
    expect(minutes).toBeLessThanOrEqual(90);
    expect(estimateDayMinutes([])).toBe(10);
  });
});

describe('workout calculations', () => {
  const sets = [
    { type: 'warmup' as const, weightKg: 60, reps: 10 },
    { type: 'working' as const, weightKg: 100, reps: 5 },
    { type: 'working' as const, weightKg: 100, reps: 6 },
    { type: 'drop' as const, weightKg: 80, reps: 8 },
  ];

  it('counts volume, sets and reps without warm-ups', () => {
    expect(exerciseStats(sets)).toEqual({
      volumeKg: 100 * 5 + 100 * 6 + 80 * 8,
      workingSets: 3,
      totalReps: 19,
      bestE1rmKg: 120, // 100 × (1 + 6/30)
      topWeightKg: 100,
      topWeightReps: 6,
      topReps: 8,
    });
    expect(
      sessionTotals([{ sets }, { sets: [{ type: 'working', weightKg: 0, reps: 12 }] }]),
    ).toEqual({
      totalVolumeKg: 1740,
      totalSets: 4,
      totalReps: 31,
    });
  });

  it('handles bodyweight sets (no load, no 1RM)', () => {
    const s = exerciseStats([{ type: 'working', weightKg: 0, reps: 12 }]);
    expect(s).toMatchObject({ volumeKg: 0, bestE1rmKg: null, topWeightKg: null, topReps: 12 });
    expect(bestsFromStats(s)).toEqual({ e1rmKg: null, weightKg: null, reps: 12, volumeKg: null });
  });

  it('detects PRs only against an existing best', () => {
    const now = bestsFromStats(exerciseStats(sets));
    expect(detectPrs(NO_BESTS, now, 'weight_reps')).toEqual([]); // first time: baseline
    const before = { e1rmKg: 115, weightKg: 100, reps: 10, volumeKg: 1500 };
    expect(detectPrs(before, now, 'weight_reps')).toEqual([
      { type: 'e1rm', value: 120, previous: 115 },
      { type: 'volume', value: 1740, previous: 1500 },
    ]);
    // Bodyweight exercises compete on reps only.
    expect(detectPrs({ ...NO_BESTS, reps: 10 }, { ...NO_BESTS, reps: 12 }, 'reps')).toEqual([
      { type: 'reps', value: 12, previous: 10 },
    ]);
    expect(detectPrs({ ...NO_BESTS, reps: 12 }, { ...NO_BESTS, reps: 12 }, 'reps')).toEqual([]);
  });

  it('merges bests field by field', () => {
    expect(
      mergeBests(
        { e1rmKg: 100, weightKg: null, reps: 5, volumeKg: 900 },
        { e1rmKg: 90, weightKg: 80, reps: 8, volumeKg: null },
      ),
    ).toEqual({ e1rmKg: 100, weightKg: 80, reps: 8, volumeKg: 900 });
  });
});

describe('logWorkoutRequestSchema', () => {
  const valid: LogWorkoutRequest = {
    clientId: 'w_0123456789abcdef',
    name: 'Push',
    startedAt: '2026-12-20T10:00:00.000Z',
    endedAt: '2026-12-20T11:00:00.000Z',
    exercises: [
      { exerciseId: 'barbell-bench-press', sets: [{ type: 'working', weightKg: 80, reps: 8 }] },
    ],
  };

  it('accepts a valid workout', () => {
    expect(logWorkoutRequestSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    [
      'an unknown exercise',
      { exercises: [{ exerciseId: 'made-up', sets: [{ type: 'working', weightKg: 1, reps: 1 }] }] },
    ],
    [
      'a set with no reps',
      { exercises: [{ exerciseId: 'push-up', sets: [{ type: 'working', weightKg: 0, reps: 0 }] }] },
    ],
    [
      'negative weight',
      {
        exercises: [{ exerciseId: 'deadlift', sets: [{ type: 'working', weightKg: -5, reps: 5 }] }],
      },
    ],
    [
      'absurd weight',
      {
        exercises: [
          { exerciseId: 'deadlift', sets: [{ type: 'working', weightKg: 5000, reps: 5 }] },
        ],
      },
    ],
    ['an exercise with no sets', { exercises: [{ exerciseId: 'deadlift', sets: [] }] }],
    ['no exercises', { exercises: [] }],
    ['a plan without a day', { planId: 'a'.repeat(24) }],
    ['a bad client id', { clientId: 'x' }],
    ['an empty name', { name: '   ' }],
  ])('rejects %s', (_label, patch) => {
    expect(logWorkoutRequestSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });

  it('rejects workouts over the set limit', () => {
    const sets = Array.from({ length: 20 }, () => ({
      type: 'working' as const,
      weightKg: 10,
      reps: 10,
    }));
    const exercises = EXERCISES.slice(0, 16).map((e) => ({ exerciseId: e.id, sets }));
    expect(logWorkoutRequestSchema.safeParse({ ...valid, exercises }).success).toBe(false);
  });
});

describe('savePlanRequestSchema and lastPerformanceQuerySchema', () => {
  it('rejects an inverted rep range, empty days and too many days', () => {
    const day = {
      name: 'A',
      exercises: [{ exerciseId: 'deadlift', sets: 3, repMin: 8, repMax: 5, restSec: 90 }],
    };
    expect(
      savePlanRequestSchema.safeParse({ name: 'P', split: 'custom', days: [day] }).success,
    ).toBe(false);
    expect(
      savePlanRequestSchema.safeParse({
        name: 'P',
        split: 'custom',
        days: [{ name: 'A', exercises: [] }],
      }).success,
    ).toBe(false);
    const ok = {
      name: 'A',
      exercises: [{ exerciseId: 'deadlift', sets: 3, repMin: 5, repMax: 8, restSec: 90 }],
    };
    expect(
      savePlanRequestSchema.safeParse({ name: 'P', split: 'custom', days: Array(8).fill(ok) })
        .success,
    ).toBe(false);
  });

  it('parses and de-duplicates exercise ids', () => {
    expect(lastPerformanceQuerySchema.parse({ ids: 'deadlift,push-up,deadlift' }).ids).toEqual([
      'deadlift',
      'push-up',
    ]);
    expect(lastPerformanceQuerySchema.safeParse({ ids: 'deadlift,nope' }).success).toBe(false);
  });
});
