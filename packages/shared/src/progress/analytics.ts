/**
 * Pure progress calculations shared by the API (which computes every response) and the app
 * (which groups the daily series for the weekly and monthly chart views). Dates are calendar
 * dates (YYYY-MM-DD) in the user's time zone; no clock or time zone is read here.
 */
import { addLocalDays, mondayOf } from '../dates';
import type { DatedValue, WeightGoalProgress } from '../schemas/progress';
import { WEIGHT_MILESTONES } from '../schemas/progress';

const round = (n: number, decimals = 2) => Math.round(n * 10 ** decimals) / 10 ** decimals;

/** The first day of the month of a YYYY-MM-DD date. */
export function monthOf(localDate: string): string {
  return `${localDate.slice(0, 7)}-01`;
}

/** The first day of the month `months` away from the month containing `localDate`. */
export function addMonths(localDate: string, months: number): string {
  const [y, m] = localDate.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  const ms = (s: string) => {
    const [y, m, d] = s.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

export type Grouping = 'day' | 'week' | 'month';

/**
 * Groups a daily series into weekly (Monday) or monthly averages, oldest first. Each bucket is
 * dated by its first day. Days without a value do not pull the average down.
 */
export function groupSeries(points: readonly DatedValue[], grouping: Grouping): DatedValue[] {
  if (grouping === 'day') return [...points];
  const key = grouping === 'week' ? mondayOf : monthOf;
  const buckets = new Map<string, { sum: number; n: number }>();
  for (const p of points) {
    const k = key(p.localDate);
    const b = buckets.get(k) ?? { sum: 0, n: 0 };
    b.sum += p.value;
    b.n += 1;
    buckets.set(k, b);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([localDate, b]) => ({ localDate, value: round(b.sum / b.n) }));
}

/**
 * A trailing average over the last `windowDays` calendar days at each point (inclusive), so a
 * gap in logging shortens the window instead of reaching further back.
 */
export function trailingAverage(points: readonly DatedValue[], windowDays = 7): DatedValue[] {
  return points.map((p, i) => {
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0; j--) {
      const q = points[j];
      if (!q || daysBetween(q.localDate, p.localDate) >= windowDays) break;
      sum += q.value;
      n += 1;
    }
    return { localDate: p.localDate, value: round(sum / n) };
  });
}

/** Points on or after `from`. */
export function since(points: readonly DatedValue[], from: string): DatedValue[] {
  return points.filter((p) => p.localDate >= from);
}

/**
 * Change of the latest value against the latest value on or before `days` days ago (or the
 * first value inside the window, when nothing is older). Null with fewer than two points.
 */
export function changeOver(
  points: readonly DatedValue[],
  days: number,
): { from: DatedValue; to: DatedValue; delta: number } | null {
  const to = points.at(-1);
  if (!to || points.length < 2) return null;
  const cutoff = addLocalDays(to.localDate, -days);
  let from: DatedValue | undefined;
  for (const p of points) {
    if (p.localDate <= cutoff) from = p;
    else break;
  }
  from ??= points.find((p) => p.localDate > cutoff && p !== to);
  if (!from || from === to) return null;
  return { from, to, delta: round(to.value - from.value) };
}

export interface WeightGoal {
  targetKg: number;
  startKg: number;
  startDate: string;
}

/**
 * Progress towards a weight goal from the daily weight series. Milestones are 25/50/75/100 % of
 * the way from the starting weight; each is dated by the first day on or after the start that
 * reached it. Progress uses the latest weight, so it can go back down.
 */
export function weightGoalProgress(
  goal: WeightGoal,
  points: readonly DatedValue[],
): WeightGoalProgress {
  const direction = goal.targetKg < goal.startKg ? 'lose' : 'gain';
  const distance = Math.abs(goal.targetKg - goal.startKg);
  const relevant = points.filter((p) => p.localDate >= goal.startDate);
  const current = relevant.at(-1)?.value ?? null;
  const covered = (kg: number) => (direction === 'lose' ? goal.startKg - kg : kg - goal.startKg);
  const pctAt = (kg: number) =>
    distance === 0 ? 100 : Math.max(0, Math.min(100, (covered(kg) / distance) * 100));

  const milestones = WEIGHT_MILESTONES.map((pct) => {
    const weightKg = round(
      direction === 'lose'
        ? goal.startKg - (distance * pct) / 100
        : goal.startKg + (distance * pct) / 100,
      1,
    );
    const hit = relevant.find((p) => pctAt(p.value) >= pct - 1e-9);
    return { pct, weightKg, reachedOn: hit?.localDate ?? null };
  });
  const progressPct = current === null ? 0 : round(pctAt(current), 1);
  return {
    targetKg: goal.targetKg,
    startKg: goal.startKg,
    startDate: goal.startDate,
    currentKg: current,
    direction,
    progressPct,
    remainingKg:
      current === null ? round(distance, 1) : round(Math.max(0, distance - covered(current)), 1),
    reachedOn: milestones.at(-1)?.reachedOn ?? null,
    milestones,
  };
}

/** Current and best run of consecutive trained weeks. The current week counts once trained. */
export function weekStreaks(
  trainedMondays: ReadonlySet<string>,
  currentMonday: string,
): { current: number; best: number } {
  let current = 0;
  let cursor = trainedMondays.has(currentMonday) ? currentMonday : addLocalDays(currentMonday, -7);
  while (trainedMondays.has(cursor)) {
    current += 1;
    cursor = addLocalDays(cursor, -7);
  }
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const monday of [...trainedMondays].sort()) {
    run = previous !== null && addLocalDays(previous, 7) === monday ? run + 1 : 1;
    best = Math.max(best, run);
    previous = monday;
  }
  return { current, best };
}

export interface SessionFacts {
  localDate: string;
  volumeKg: number;
  sets: number;
  durationSec: number;
}

/** Sums sessions into buckets starting at each of `starts` (ascending), keyed by `keyOf`. */
export function bucketSessions(
  sessions: readonly SessionFacts[],
  starts: readonly string[],
  keyOf: (localDate: string) => string,
) {
  const byKey = new Map(
    starts.map((start) => [
      start,
      { start, sessions: 0, days: new Set<string>(), volumeKg: 0, sets: 0, durationSec: 0 },
    ]),
  );
  for (const s of sessions) {
    const b = byKey.get(keyOf(s.localDate));
    if (!b) continue;
    b.sessions += 1;
    b.days.add(s.localDate);
    b.volumeKg += s.volumeKg;
    b.sets += s.sets;
    b.durationSec += s.durationSec;
  }
  return [...byKey.values()].map((b) => ({
    start: b.start,
    sessions: b.sessions,
    activeDays: b.days.size,
    volumeKg: round(b.volumeKg, 1),
    sets: b.sets,
    durationSec: Math.round(b.durationSec),
  }));
}
