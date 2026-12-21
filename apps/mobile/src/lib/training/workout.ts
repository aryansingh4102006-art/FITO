/**
 * The workout in progress, as plain data and pure functions. It lives on the phone until the
 * user finishes (lib/training/active-workout.ts persists it), so a dropped connection or a closed
 * app never loses sets. Weights are typed in the user's unit (kg or lb) and converted to kg only
 * when the finished workout is built for upload.
 */
import {
  exerciseStats,
  getExercise,
  KG_PER_LB,
  TRAINING_LIMITS,
  type LogWorkoutRequest,
  type SetType,
  type WorkoutSetInput,
} from '@fito/shared';

export type WeightUnit = 'kg' | 'lb';

export interface DraftSet {
  key: string;
  type: SetType;
  /** As typed, in the workout's unit. Empty: not entered yet. */
  weight: string;
  reps: string;
  done: boolean;
}

export interface DraftExercise {
  key: string;
  exerciseId: string;
  restSec: number;
  /** From the plan, shown as a hint ("8–12 reps"). */
  target: { repMin: number; repMax: number } | null;
  /** The sets from the last time this exercise was logged (kg), when known. */
  previous: WorkoutSetInput[] | null;
  sets: DraftSet[];
}

export interface ActiveWorkout {
  version: 1;
  clientId: string;
  name: string;
  planId: string | null;
  planDayIndex: number | null;
  /** ISO time the workout started. */
  startedAt: string;
  unit: WeightUnit;
  exercises: DraftExercise[];
  /** The running rest timer, if any. */
  rest: { endsAt: number; totalSec: number } | null;
}

let counter = 0;
/** Random URL-safe id. Not a secret: it only makes a retried upload idempotent. */
export function newId(prefix = 'w'): string {
  counter = (counter + 1) % 1_000_000;
  const random = Array.from({ length: 4 }, () =>
    Math.floor(Math.random() * 0xffffffff)
      .toString(36)
      .padStart(7, '0'),
  ).join('');
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${random}`.slice(0, 64);
}

// Units ----------------------------------------------------------------------------------------

export const toKg = (value: number, unit: WeightUnit) =>
  Math.round((unit === 'lb' ? value * KG_PER_LB : value) * 100) / 100;

export const fromKg = (kg: number, unit: WeightUnit) =>
  Math.round((unit === 'lb' ? kg / KG_PER_LB : kg) * 10) / 10;

/** "82.5" (no trailing ".0"). */
export function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${formatNumber(fromKg(kg, unit))} ${unit}`;
}

/** Parses "80", "80.5" or "80,5". Null when empty or not a number. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Building a workout ---------------------------------------------------------------------------

export const DEFAULT_REST_SEC = { compound: 120, isolation: 60 } as const;

const set = (): DraftSet => ({
  key: newId('s'),
  type: 'working',
  weight: '',
  reps: '',
  done: false,
});

export function newExercise(
  exerciseId: string,
  options: { sets?: number; restSec?: number; target?: DraftExercise['target'] } = {},
): DraftExercise {
  const mechanics = getExercise(exerciseId)?.mechanics ?? 'compound';
  return {
    key: newId('e'),
    exerciseId,
    restSec: options.restSec ?? DEFAULT_REST_SEC[mechanics],
    target: options.target ?? null,
    previous: null,
    sets: Array.from({ length: Math.max(1, options.sets ?? 3) }, set),
  };
}

export interface StartInput {
  name: string;
  planId?: string | null;
  planDayIndex?: number | null;
  exercises?: {
    exerciseId: string;
    sets: number;
    repMin: number;
    repMax: number;
    restSec: number;
  }[];
}

export function startWorkout(input: StartInput, unit: WeightUnit, now: Date): ActiveWorkout {
  return {
    version: 1,
    clientId: newId('w'),
    name: input.name.trim() || 'Workout',
    planId: input.planId ?? null,
    planDayIndex: input.planDayIndex ?? null,
    startedAt: now.toISOString(),
    unit,
    exercises: (input.exercises ?? []).map((e) =>
      newExercise(e.exerciseId, {
        sets: e.sets,
        restSec: e.restSec,
        target: { repMin: e.repMin, repMax: e.repMax },
      }),
    ),
    rest: null,
  };
}

const mapExercise = (
  w: ActiveWorkout,
  key: string,
  fn: (e: DraftExercise) => DraftExercise,
): ActiveWorkout => ({
  ...w,
  exercises: w.exercises.map((e) => (e.key === key ? fn(e) : e)),
});

export function addExercises(w: ActiveWorkout, exerciseIds: string[]): ActiveWorkout {
  const room = TRAINING_LIMITS.sessionExercisesMax - w.exercises.length;
  return {
    ...w,
    exercises: [...w.exercises, ...exerciseIds.slice(0, room).map((id) => newExercise(id))],
  };
}

export const removeExercise = (w: ActiveWorkout, key: string): ActiveWorkout => ({
  ...w,
  exercises: w.exercises.filter((e) => e.key !== key),
});

export function moveExercise(w: ActiveWorkout, key: string, by: -1 | 1): ActiveWorkout {
  const i = w.exercises.findIndex((e) => e.key === key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= w.exercises.length) return w;
  const exercises = [...w.exercises];
  [exercises[i], exercises[j]] = [exercises[j] as DraftExercise, exercises[i] as DraftExercise];
  return { ...w, exercises };
}

/** Adds a set, copying the last set's numbers so the next one is one tap away. */
export function addSet(w: ActiveWorkout, exerciseKey: string): ActiveWorkout {
  return mapExercise(w, exerciseKey, (e) => {
    if (e.sets.length >= TRAINING_LIMITS.setsPerExerciseMax) return e;
    const last = e.sets.at(-1);
    return {
      ...e,
      sets: [...e.sets, { ...set(), weight: last?.weight ?? '', reps: last?.reps ?? '' }],
    };
  });
}

export const removeSet = (w: ActiveWorkout, exerciseKey: string, setKey: string): ActiveWorkout =>
  mapExercise(w, exerciseKey, (e) => ({ ...e, sets: e.sets.filter((s) => s.key !== setKey) }));

export function updateSet(
  w: ActiveWorkout,
  exerciseKey: string,
  setKey: string,
  patch: Partial<Pick<DraftSet, 'weight' | 'reps' | 'type'>>,
): ActiveWorkout {
  return mapExercise(w, exerciseKey, (e) => ({
    ...e,
    sets: e.sets.map((s) => (s.key === setKey ? { ...s, ...patch } : s)),
  }));
}

const NEXT_TYPE: Record<SetType, SetType> = {
  working: 'warmup',
  warmup: 'drop',
  drop: 'failure',
  failure: 'working',
};

export function cycleSetType(w: ActiveWorkout, exerciseKey: string, setKey: string): ActiveWorkout {
  const s = w.exercises.find((e) => e.key === exerciseKey)?.sets.find((x) => x.key === setKey);
  return s ? updateSet(w, exerciseKey, setKey, { type: NEXT_TYPE[s.type] }) : w;
}

export const setRestTime = (
  w: ActiveWorkout,
  exerciseKey: string,
  restSec: number,
): ActiveWorkout =>
  mapExercise(w, exerciseKey, (e) => ({
    ...e,
    restSec: Math.max(0, Math.min(TRAINING_LIMITS.restSecMax, Math.round(restSec))),
  }));

export const rename = (w: ActiveWorkout, name: string): ActiveWorkout => ({ ...w, name });

/** Previous sets fetched from the server; only fills exercises that have none yet. */
export function withPrevious(
  w: ActiveWorkout,
  items: { exerciseId: string; sets: WorkoutSetInput[] }[],
): ActiveWorkout {
  const byId = new Map(items.map((i) => [i.exerciseId, i.sets]));
  return {
    ...w,
    exercises: w.exercises.map((e) =>
      e.previous === null && byId.has(e.exerciseId)
        ? { ...e, previous: byId.get(e.exerciseId) ?? null }
        : e,
    ),
  };
}

/** What a blank set will be logged as: last time's numbers for that set, else the plan target. */
export function placeholderFor(
  e: DraftExercise,
  index: number,
  unit: WeightUnit,
): { weight: string; reps: string } {
  const previousWorking = e.previous?.filter((s) => s.type !== 'warmup') ?? [];
  const prev = previousWorking[index] ?? previousWorking.at(-1);
  return {
    weight: prev ? formatNumber(fromKg(prev.weightKg, unit)) : '',
    reps: prev ? String(prev.reps) : e.target ? String(e.target.repMin) : '',
  };
}

export type ToggleResult = { workout: ActiveWorkout; error: string | null };

/**
 * Ticks a set done (or undone). Blank fields take their placeholder, so what the user sees is
 * what gets logged; a set that still has no reps (or no weight, for loaded lifts) is refused.
 * Ticking a set done starts the exercise's rest timer.
 */
export function toggleSetDone(
  w: ActiveWorkout,
  exerciseKey: string,
  setKey: string,
  nowMs: number,
): ToggleResult {
  const e = w.exercises.find((x) => x.key === exerciseKey);
  const index = e?.sets.findIndex((s) => s.key === setKey) ?? -1;
  const s = e?.sets[index];
  if (!e || !s) return { workout: w, error: null };
  if (s.done) return { workout: updateDone(w, exerciseKey, setKey, false, s), error: null };

  const hint = placeholderFor(e, index, w.unit);
  const weight = s.weight.trim() || hint.weight;
  const reps = s.reps.trim() || hint.reps;
  const loaded = getExercise(e.exerciseId)?.tracking !== 'reps';
  const error = setError({ weight, reps }, loaded, w.unit);
  if (error) return { workout: w, error };

  const next = updateDone(w, exerciseKey, setKey, true, {
    ...s,
    weight: loaded ? weight : weight || '0',
    reps,
  });
  return {
    workout:
      e.restSec > 0
        ? { ...next, rest: { endsAt: nowMs + e.restSec * 1000, totalSec: e.restSec } }
        : next,
    error: null,
  };
}

function updateDone(
  w: ActiveWorkout,
  exerciseKey: string,
  setKey: string,
  done: boolean,
  s: DraftSet,
) {
  return mapExercise(w, exerciseKey, (e) => ({
    ...e,
    sets: e.sets.map((x) => (x.key === setKey ? { ...s, done } : x)),
  }));
}

/** Null when the set is valid, else a message for the user. */
export function setError(
  s: Pick<DraftSet, 'weight' | 'reps'>,
  loaded: boolean,
  unit: WeightUnit,
): string | null {
  const reps = parseNumber(s.reps);
  if (reps === null || !Number.isInteger(reps) || reps < 1 || reps > TRAINING_LIMITS.repsMax)
    return `Enter reps as a whole number from 1 to ${TRAINING_LIMITS.repsMax}.`;
  const weight = s.weight.trim() === '' && !loaded ? 0 : parseNumber(s.weight);
  if (weight === null)
    return loaded ? `Enter the weight in ${unit}.` : 'Enter added weight, or leave it empty.';
  if (toKg(weight, unit) > TRAINING_LIMITS.weightKgMax)
    return 'That weight looks too heavy. Check the number.';
  return null;
}

// Rest timer ------------------------------------------------------------------------------------

export const adjustRest = (w: ActiveWorkout, bySec: number, nowMs: number): ActiveWorkout => {
  if (!w.rest) return w;
  const endsAt = w.rest.endsAt + bySec * 1000;
  return endsAt <= nowMs
    ? { ...w, rest: null }
    : {
        ...w,
        rest: { endsAt, totalSec: Math.max(w.rest.totalSec, Math.ceil((endsAt - nowMs) / 1000)) },
      };
};

export const skipRest = (w: ActiveWorkout): ActiveWorkout => ({ ...w, rest: null });

// Finishing ---------------------------------------------------------------------------------------

const doneSets = (e: DraftExercise) => e.sets.filter((s) => s.done);

export function liveTotals(w: ActiveWorkout): { volumeKg: number; sets: number } {
  let volumeKg = 0;
  let sets = 0;
  for (const e of w.exercises) {
    const stats = exerciseStats(
      doneSets(e).map((s) => ({
        type: s.type,
        weightKg: toKg(parseNumber(s.weight) ?? 0, w.unit),
        reps: parseNumber(s.reps) ?? 0,
      })),
    );
    volumeKg += stats.volumeKg;
    sets += stats.workingSets;
  }
  return { volumeKg: Math.round(volumeKg), sets };
}

export const incompleteSets = (w: ActiveWorkout) =>
  w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);

export type BuildResult = { ok: true; request: LogWorkoutRequest } | { ok: false; message: string };

/** The upload for a finished workout: completed sets only, weights in kg. */
export function buildLogRequest(w: ActiveWorkout, endedAt: Date): BuildResult {
  const exercises: LogWorkoutRequest['exercises'] = [];
  for (const e of w.exercises) {
    const sets = doneSets(e);
    if (sets.length === 0) continue;
    const loaded = getExercise(e.exerciseId)?.tracking !== 'reps';
    const out: WorkoutSetInput[] = [];
    for (const s of sets) {
      const error = setError(s, loaded, w.unit);
      if (error)
        return {
          ok: false,
          message: `${getExercise(e.exerciseId)?.name ?? 'An exercise'}: ${error}`,
        };
      out.push({
        type: s.type,
        weightKg: toKg(parseNumber(s.weight) ?? 0, w.unit),
        reps: parseNumber(s.reps) ?? 0,
      });
    }
    exercises.push({
      exerciseId: e.exerciseId,
      sets: out.slice(0, TRAINING_LIMITS.setsPerExerciseMax),
    });
  }
  if (exercises.length === 0)
    return { ok: false, message: 'Tick off at least one set before finishing.' };
  const start = new Date(w.startedAt);
  const end = endedAt < start ? start : endedAt;
  return {
    ok: true,
    request: {
      clientId: w.clientId,
      name: w.name.trim() || 'Workout',
      ...(w.planId !== null && w.planDayIndex !== null
        ? { planId: w.planId, planDayIndex: w.planDayIndex }
        : {}),
      startedAt: start.toISOString(),
      // The server allows at most 8 hours; a workout left open longer is capped.
      endedAt: new Date(
        Math.min(end.getTime(), start.getTime() + TRAINING_LIMITS.durationMaxSec * 1000),
      ).toISOString(),
      exercises,
    },
  };
}

/** A persisted draft that still has the expected shape (files can be from an older version). */
export function isActiveWorkout(value: unknown): value is ActiveWorkout {
  if (!value || typeof value !== 'object') return false;
  const w = value as Partial<ActiveWorkout>;
  return (
    w.version === 1 &&
    typeof w.clientId === 'string' &&
    typeof w.startedAt === 'string' &&
    Array.isArray(w.exercises) &&
    (w.unit === 'kg' || w.unit === 'lb')
  );
}
