/**
 * The plan editor's state: a template or saved plan turned into editable days, and back into a
 * request the server validates again (savePlanRequestSchema is shared).
 */
import {
  DEFAULT_PLAN_EXERCISE,
  PLAN_SPLIT_LABELS,
  PLAN_TEMPLATES,
  savePlanRequestSchema,
  TRAINING_LIMITS,
  type PlanSplit,
  type SavePlanRequest,
  type WorkoutPlan,
} from '@fito/shared';
import { newId } from '@/lib/training/workout';

export interface DraftPlanExercise {
  key: string;
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
}

export interface DraftPlanDay {
  key: string;
  name: string;
  exercises: DraftPlanExercise[];
}

export interface PlanDraft {
  name: string;
  split: PlanSplit;
  days: DraftPlanDay[];
}

const withKeys = (days: { name: string; exercises: Omit<DraftPlanExercise, 'key'>[] }[]) =>
  days.map((d) => ({
    key: newId('d'),
    name: d.name,
    exercises: d.exercises.map((e) => ({ key: newId('x'), ...e })),
  }));

export function draftFromTemplate(split: PlanSplit): PlanDraft {
  if (split === 'custom')
    return { name: 'My plan', split, days: withKeys([{ name: 'Day 1', exercises: [] }]) };
  const t = PLAN_TEMPLATES[split];
  return { name: t.name, split, days: withKeys(t.days) };
}

export function draftFromPlan(plan: WorkoutPlan): PlanDraft {
  return { name: plan.name, split: plan.split, days: withKeys(plan.days) };
}

const mapDay = (d: PlanDraft, key: string, fn: (day: DraftPlanDay) => DraftPlanDay): PlanDraft => ({
  ...d,
  days: d.days.map((day) => (day.key === key ? fn(day) : day)),
});

export function addDay(d: PlanDraft): PlanDraft {
  if (d.days.length >= TRAINING_LIMITS.daysMax) return d;
  return {
    ...d,
    days: [...d.days, { key: newId('d'), name: `Day ${d.days.length + 1}`, exercises: [] }],
  };
}

export const removeDay = (d: PlanDraft, key: string): PlanDraft => ({
  ...d,
  days: d.days.filter((day) => day.key !== key),
});

export const renameDay = (d: PlanDraft, key: string, name: string): PlanDraft =>
  mapDay(d, key, (day) => ({ ...day, name }));

export function addExercisesToDay(d: PlanDraft, dayKey: string, ids: string[]): PlanDraft {
  return mapDay(d, dayKey, (day) => ({
    ...day,
    exercises: [
      ...day.exercises,
      ...ids
        .slice(0, TRAINING_LIMITS.exercisesPerDayMax - day.exercises.length)
        .map((exerciseId) => ({ key: newId('x'), exerciseId, ...DEFAULT_PLAN_EXERCISE })),
    ],
  }));
}

export const removePlanExercise = (d: PlanDraft, dayKey: string, key: string): PlanDraft =>
  mapDay(d, dayKey, (day) => ({ ...day, exercises: day.exercises.filter((e) => e.key !== key) }));

export function movePlanExercise(d: PlanDraft, dayKey: string, key: string, by: -1 | 1): PlanDraft {
  return mapDay(d, dayKey, (day) => {
    const i = day.exercises.findIndex((e) => e.key === key);
    const j = i + by;
    if (i < 0 || j < 0 || j >= day.exercises.length) return day;
    const exercises = [...day.exercises];
    [exercises[i], exercises[j]] = [
      exercises[j] as DraftPlanExercise,
      exercises[i] as DraftPlanExercise,
    ];
    return { ...day, exercises };
  });
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Steps one target field, keeping the rep range valid (min ≤ max). */
export function stepTarget(
  d: PlanDraft,
  dayKey: string,
  key: string,
  field: 'sets' | 'repMin' | 'repMax' | 'restSec',
  by: number,
): PlanDraft {
  return mapDay(d, dayKey, (day) => ({
    ...day,
    exercises: day.exercises.map((e) => {
      if (e.key !== key) return e;
      if (field === 'sets')
        return { ...e, sets: clamp(e.sets + by, 1, TRAINING_LIMITS.targetSetsMax) };
      if (field === 'restSec')
        return { ...e, restSec: clamp(e.restSec + by, 0, TRAINING_LIMITS.restSecMax) };
      if (field === 'repMin') {
        const repMin = clamp(e.repMin + by, 1, TRAINING_LIMITS.repsMax);
        return { ...e, repMin, repMax: Math.max(e.repMax, repMin) };
      }
      const repMax = clamp(e.repMax + by, 1, TRAINING_LIMITS.repsMax);
      return { ...e, repMax, repMin: Math.min(e.repMin, repMax) };
    }),
  }));
}

export type PlanValidation =
  { ok: true; request: SavePlanRequest } | { ok: false; message: string };

/** The request for the server, or the first problem in words. */
export function toPlanRequest(d: PlanDraft, activate?: boolean): PlanValidation {
  const body = {
    name: d.name,
    split: d.split,
    days: d.days.map((day) => ({
      name: day.name,
      exercises: day.exercises.map(({ exerciseId, sets, repMin, repMax, restSec }) => ({
        exerciseId,
        sets,
        repMin,
        repMax,
        restSec,
      })),
    })),
    ...(activate !== undefined ? { activate } : {}),
  };
  const parsed = savePlanRequestSchema.safeParse(body);
  if (parsed.success) return { ok: true, request: parsed.data };
  const issue = parsed.error.issues[0];
  const dayIndex =
    issue?.path[0] === 'days' && typeof issue.path[1] === 'number' ? issue.path[1] : null;
  const where = dayIndex !== null ? `${d.days[dayIndex]?.name || `Day ${dayIndex + 1}`}: ` : '';
  return { ok: false, message: `${where}${issue?.message ?? 'Check the plan and try again.'}` };
}

export const splitLabel = (split: PlanSplit) => PLAN_SPLIT_LABELS[split];
