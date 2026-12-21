/**
 * What each Home section shows, derived from the account's own data: `/me` (targets, profile),
 * today's diary, `/training/summary`, `/progress/body`, `/progress/training` and the workout in
 * progress on this phone. Pure functions, so every number on Home can be tested.
 */
import {
  MEAL_LABELS,
  MEALS,
  addLocalDays,
  changeOver,
  sumNutrients,
  type BodyProgress,
  type FoodDay,
  type FoodLogEntry,
  type Meal,
  type Nutrients,
  type NutritionTargetsView,
  type TrainingProgress,
  type TrainingSummary,
} from '@fito/shared';

/** One section's data: loading, failed (with a retry) or ready. */
export type Section<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string; offline: boolean; onRetry: () => void }
  | { status: 'ready'; data: T };

export interface MacroLine {
  consumed: number;
  target: number;
}

export interface NutritionView {
  /** Null when the account has no targets yet (onboarding incomplete). */
  targetKcal: number | null;
  consumedKcal: number;
  protein: MacroLine;
  carbs: MacroLine;
  fat: MacroLine;
}

export function nutritionView(
  targets: Pick<NutritionTargetsView, 'kcal' | 'proteinG' | 'carbsG' | 'fatG'> | null,
  eaten: Pick<Nutrients, 'kcal' | 'proteinG' | 'carbsG' | 'fatG'> | null,
): NutritionView {
  const g = (n: number | undefined) => Math.round(n ?? 0);
  return {
    targetKcal: targets?.kcal ?? null,
    consumedKcal: g(eaten?.kcal),
    protein: { consumed: g(eaten?.proteinG), target: targets?.proteinG ?? 0 },
    carbs: { consumed: g(eaten?.carbsG), target: targets?.carbsG ?? 0 },
    fat: { consumed: g(eaten?.fatG), target: targets?.fatG ?? 0 },
  };
}

export type CalorieTone = 'neutral' | 'positive' | 'over';

/**
 * The encouraging line under remaining calories. It follows what was actually eaten, stays kind
 * when the target is passed, and never praises a day with nothing logged.
 */
export function calorieMessage(
  consumedKcal: number,
  targetKcal: number,
): { tone: CalorieTone; text: string } {
  if (targetKcal <= 0 || consumedKcal <= 0)
    return { tone: 'neutral', text: 'Log your first meal to get started.' };
  const ratio = consumedKcal / targetKcal;
  if (ratio < 0.25) return { tone: 'positive', text: 'Good start. Keep fuelling up!' };
  if (ratio < 0.75) return { tone: 'positive', text: 'Great progress!' };
  if (ratio < 0.95) return { tone: 'positive', text: 'Almost there. Nice work!' };
  if (ratio <= 1.05) return { tone: 'positive', text: 'On target. Well done!' };
  return { tone: 'over', text: 'Over target today. Tomorrow is a fresh start.' };
}

/** The first word of the profile name, for the greeting. */
export function firstName(displayName: string | null | undefined): string | null {
  return displayName?.trim().split(/\s+/)[0] || null;
}

/** One logged meal on Home: its foods in the order they were logged. */
export interface MealCard {
  meal: Meal;
  label: string;
  entries: FoodLogEntry[];
  kcal: number;
  /** "Dal + Rice + Sabzi", or "Dal + Rice + Sabzi + 2 more". */
  foods: string;
}

export function foodList(names: readonly string[], max = 3): string {
  const shown = names.slice(0, max).join(' + ');
  return names.length > max ? `${shown} + ${names.length - max} more` : shown;
}

/** Today's meals that have food, in diary order (breakfast, lunch, dinner, snack). */
export function mealCards(day: FoodDay): MealCard[] {
  return MEALS.flatMap((meal) => {
    const entries = day.meals[meal];
    if (entries.length === 0) return [];
    return [
      {
        meal,
        label: MEAL_LABELS[meal],
        entries,
        kcal: Math.round(sumNutrients(entries.map((e) => e.nutrients)).kcal),
        foods: foodList(entries.map((e) => e.name)),
      },
    ];
  });
}

export type WorkoutStatus =
  | { kind: 'in_progress'; name: string; startedAt: string }
  | {
      kind: 'done';
      name: string;
      durationSec: number;
      volumeKg: number;
      sets: number;
      /** The next plan day, for tomorrow. */
      next: NextDay | null;
    }
  | { kind: 'planned'; planName: string; day: NextDay }
  | { kind: 'no_plan' };

export interface NextDay {
  name: string;
  muscles: string[];
  exerciseCount: number;
  estimatedMinutes: number;
}

/** Today's workout: running on this phone, already done, planned, or nothing planned. */
export function workoutStatus(
  summary: TrainingSummary,
  active: { name: string; startedAt: string } | null,
): WorkoutStatus {
  if (active) return { kind: 'in_progress', name: active.name, startedAt: active.startedAt };
  const plan = summary.activePlan;
  const next: NextDay | null = plan
    ? {
        name: plan.nextDay.name,
        muscles: plan.nextDay.muscles,
        exerciseCount: plan.nextDay.exerciseCount,
        estimatedMinutes: plan.nextDay.estimatedMinutes,
      }
    : null;
  const todays = summary.recentSessions.filter((s) => s.localDate === summary.localDate);
  const last = todays[0];
  if (last)
    return {
      kind: 'done',
      name: todays.length > 1 ? `${todays.length} workouts` : last.name,
      durationSec: todays.reduce((t, s) => t + s.durationSec, 0),
      volumeKg: todays.reduce((t, s) => t + s.totalVolumeKg, 0),
      sets: todays.reduce((t, s) => t + s.totalSets, 0),
      next,
    };
  if (plan && next) return { kind: 'planned', planName: plan.name, day: next };
  return { kind: 'no_plan' };
}

export interface WeekView {
  today: string;
  days: { localDate: string; trained: boolean; isToday: boolean; isFuture: boolean }[];
  sessions: number;
  activeDays: number;
  /** Training days a week from the profile, or null when not set. */
  target: number | null;
  volumeKg: number;
  durationSec: number;
  streakWeeks: number;
  /** Over the last 12 complete weeks, from `/progress/training`; null until it loads. */
  consistency: { pct: number; weeksOnTarget: number; weeksTrained: number; weeks: number } | null;
}

export function weekView(
  summary: TrainingSummary,
  target: number | null,
  progress: TrainingProgress | null,
): WeekView {
  const today = summary.localDate;
  const days = summary.week.map((d) => ({
    localDate: d.localDate,
    trained: d.trained,
    isToday: d.localDate === today,
    isFuture: d.localDate > today,
  }));
  return {
    today,
    days,
    sessions: summary.thisWeek.sessions,
    activeDays: days.filter((d) => d.trained).length,
    target: progress?.weeklyTarget ?? target,
    volumeKg: summary.thisWeek.volumeKg,
    durationSec: summary.thisWeek.durationSec,
    streakWeeks: summary.streakWeeks,
    consistency: progress
      ? {
          pct: progress.consistency.pct,
          weeksOnTarget: progress.consistency.weeksOnTarget,
          weeksTrained: progress.consistency.weeksTrained,
          weeks: progress.consistency.weeks,
        }
      : null,
  };
}

export interface BodyView {
  latest: { kg: number; localDate: string } | null;
  /** Change over about the last 30 days; null with fewer than two weigh-ins. */
  change: { kg: number; fromDate: string } | null;
  goal: {
    targetKg: number;
    progressPct: number;
    remainingKg: number;
    direction: 'lose' | 'gain';
    reached: boolean;
  } | null;
  /** Weigh-ins of the last 90 days, oldest first, for the small chart. */
  trend: number[];
}

const RECENT_DAYS = 30;
const TREND_DAYS = 90;

export function bodyView(body: BodyProgress): BodyView {
  const last = body.weight.at(-1);
  const change = changeOver(body.weight, RECENT_DAYS);
  const cutoff = last ? addLocalDays(last.localDate, -TREND_DAYS) : '';
  return {
    latest: last ? { kg: last.value, localDate: last.localDate } : null,
    change: change
      ? { kg: Math.round(change.delta * 10) / 10, fromDate: change.from.localDate }
      : null,
    goal: body.goal
      ? {
          targetKg: body.goal.targetKg,
          progressPct: body.goal.progressPct,
          remainingKg: body.goal.remainingKg,
          direction: body.goal.direction,
          reached: body.goal.reachedOn !== null,
        }
      : null,
    trend: body.weight.filter((p) => p.localDate >= cutoff).map((p) => p.value),
  };
}

/** Whether a weight change moves towards the goal (null without a goal or change). */
export function towardsGoal(view: BodyView): boolean | null {
  if (!view.goal || !view.change || view.change.kg === 0) return null;
  return view.goal.direction === 'lose' ? view.change.kg < 0 : view.change.kg > 0;
}

/** Up to two initials from the display name, else from the email; "F" as a last resort. */
export function initialsOf(name: string | null | undefined, email?: string | null): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length > 0)
    return words
      .slice(0, 2)
      .map((w) => w.charAt(0).toLocaleUpperCase())
      .join('');
  const local = (email ?? '').split('@')[0] ?? '';
  return local ? local.charAt(0).toLocaleUpperCase() : 'F';
}

/** "52 min" or "1 h 05 min". */
export function durationLabel(totalSec: number): string {
  const minutes = Math.round(totalSec / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}
