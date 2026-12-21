/**
 * Workout calculations shared by the API (the source of truth for stored summaries and PRs) and
 * the app (live totals while a session is in progress). Pure functions, no I/O.
 */
import { roundTo } from '../units';
import type { ExerciseTracking } from './exercises';
import { estimateOneRepMax } from './strength';

export const SET_TYPES = ['working', 'warmup', 'drop', 'failure'] as const;
export type SetType = (typeof SET_TYPES)[number];

export interface WorkoutSet {
  type: SetType;
  /** The load in kg; for bodyweight exercises, added load (0 when none). */
  weightKg: number;
  reps: number;
}

/** One exercise's numbers in one session. Warm-up sets never count. */
export interface ExerciseStats {
  /** Σ weight × reps of the counted sets. */
  volumeKg: number;
  /** Non-warm-up sets with at least one rep. */
  workingSets: number;
  totalReps: number;
  /** Best Epley estimate (sets of 1–12 reps with load), or null. */
  bestE1rmKg: number | null;
  /** Heaviest counted set, or null when no set had load. */
  topWeightKg: number | null;
  /** Reps of that heaviest set. */
  topWeightReps: number | null;
  /** Most reps in one counted set. */
  topReps: number;
}

const counted = (sets: readonly WorkoutSet[]) =>
  sets.filter((s) => s.type !== 'warmup' && s.reps > 0);

export function exerciseStats(sets: readonly WorkoutSet[]): ExerciseStats {
  const work = counted(sets);
  let bestE1rmKg: number | null = null;
  let topWeightKg: number | null = null;
  let topWeightReps: number | null = null;
  let topReps = 0;
  let volume = 0;
  let totalReps = 0;
  for (const s of work) {
    volume += s.weightKg * s.reps;
    totalReps += s.reps;
    topReps = Math.max(topReps, s.reps);
    if (s.weightKg > 0) {
      const e = estimateOneRepMax(s.weightKg, s.reps);
      if (e !== null && (bestE1rmKg === null || e > bestE1rmKg)) bestE1rmKg = e;
      if (
        topWeightKg === null ||
        s.weightKg > topWeightKg ||
        (s.weightKg === topWeightKg && s.reps > (topWeightReps ?? 0))
      ) {
        topWeightKg = s.weightKg;
        topWeightReps = s.reps;
      }
    }
  }
  return {
    volumeKg: roundTo(volume, 1),
    workingSets: work.length,
    totalReps,
    bestE1rmKg,
    topWeightKg,
    topWeightReps,
    topReps,
  };
}

export interface SessionTotals {
  totalVolumeKg: number;
  totalSets: number;
  totalReps: number;
}

export function sessionTotals(
  exercises: readonly { sets: readonly WorkoutSet[] }[],
): SessionTotals {
  let volume = 0;
  let sets = 0;
  let reps = 0;
  for (const e of exercises) {
    const s = exerciseStats(e.sets);
    volume += s.volumeKg;
    sets += s.workingSets;
    reps += s.totalReps;
  }
  return { totalVolumeKg: roundTo(volume, 1), totalSets: sets, totalReps: reps };
}

export const PR_TYPES = ['e1rm', 'weight', 'reps', 'volume'] as const;
export type PrType = (typeof PR_TYPES)[number];

export const PR_LABELS: Record<PrType, string> = {
  e1rm: 'Estimated 1RM',
  weight: 'Heaviest weight',
  reps: 'Most reps',
  volume: 'Best volume',
};

/** A user's all-time bests for one exercise (null: never achieved). */
export interface ExerciseBests {
  e1rmKg: number | null;
  weightKg: number | null;
  reps: number | null;
  volumeKg: number | null;
}

export const NO_BESTS: ExerciseBests = { e1rmKg: null, weightKg: null, reps: null, volumeKg: null };

export function bestsFromStats(stats: ExerciseStats): ExerciseBests {
  return {
    e1rmKg: stats.bestE1rmKg,
    weightKg: stats.topWeightKg,
    reps: stats.workingSets > 0 ? stats.topReps : null,
    volumeKg: stats.volumeKg > 0 ? stats.volumeKg : null,
  };
}

/** Which records each kind of exercise competes on. */
const PR_TYPES_BY_TRACKING: Record<ExerciseTracking, readonly PrType[]> = {
  weight_reps: ['e1rm', 'weight', 'volume'],
  reps: ['reps'],
};

const BEST_KEY: Record<PrType, keyof ExerciseBests> = {
  e1rm: 'e1rmKg',
  weight: 'weightKg',
  reps: 'reps',
  volume: 'volumeKg',
};

export interface DetectedPr {
  type: PrType;
  value: number;
  previous: number;
}

/**
 * Personal records set by this session: a value that beats an existing best. The first time an
 * exercise is logged only sets the baseline, so a beginner's first workout is not ten "PRs".
 */
export function detectPrs(
  previous: ExerciseBests,
  current: ExerciseBests,
  tracking: ExerciseTracking,
): DetectedPr[] {
  const prs: DetectedPr[] = [];
  for (const type of PR_TYPES_BY_TRACKING[tracking]) {
    const key = BEST_KEY[type];
    const before = previous[key];
    const now = current[key];
    if (before !== null && now !== null && now > before + 1e-9)
      prs.push({ type, value: now, previous: before });
  }
  return prs;
}

/** The better of two sets of bests, field by field. */
export function mergeBests(a: ExerciseBests, b: ExerciseBests): ExerciseBests {
  const max = (x: number | null, y: number | null) =>
    x === null ? y : y === null ? x : Math.max(x, y);
  return {
    e1rmKg: max(a.e1rmKg, b.e1rmKg),
    weightKg: max(a.weightKg, b.weightKg),
    reps: max(a.reps, b.reps),
    volumeKg: max(a.volumeKg, b.volumeKg),
  };
}

/** Rough session length for a plan day: ~40 s per set plus the rest after it, plus a warm-up. */
export function estimateDayMinutes(
  exercises: readonly { sets: number; restSec: number }[],
): number {
  const seconds = exercises.reduce((t, e) => t + e.sets * (40 + e.restSec), 0);
  return Math.max(10, Math.round(seconds / 60 / 5) * 5 + 5);
}
