import { roundTo } from '../units';

/** Above this rep count, rep-max formulas become unreliable, so we do not estimate. */
export const MAX_REPS_FOR_E1RM = 12;

export interface LoggedSet {
  weightKg: number;
  reps: number;
  type?: 'warmup' | 'working' | 'drop' | 'failure';
}

/**
 * Estimated one-rep max (Epley). Returns null for sets that cannot be estimated reliably.
 */
export function estimateOneRepMax(weightKg: number, reps: number): number | null {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (!Number.isInteger(reps) || reps < 1 || reps > MAX_REPS_FOR_E1RM) return null;
  if (reps === 1) return roundTo(weightKg, 1);
  return roundTo(weightKg * (1 + reps / 30), 1);
}

/** Training volume (kg × reps) of non-warm-up sets. */
export function sessionVolumeKg(sets: readonly LoggedSet[]): number {
  return roundTo(
    sets
      .filter((s) => s.type !== 'warmup' && s.weightKg > 0 && s.reps > 0)
      .reduce((total, s) => total + s.weightKg * s.reps, 0),
    1,
  );
}

/** Best estimated 1RM across sets, or null if none can be estimated. */
export function bestEstimatedOneRepMax(sets: readonly LoggedSet[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    if (s.type === 'warmup') continue;
    const e = estimateOneRepMax(s.weightKg, s.reps);
    if (e !== null && (best === null || e > best)) best = e;
  }
  return best;
}
