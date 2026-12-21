/**
 * Starting points for a new workout plan. Choosing one fills the plan editor, where every day,
 * exercise, set count, rep range and rest can be changed before saving. "custom" starts empty.
 */
import type { PlanSplit } from '../schemas/training';

export interface TemplateExercise {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
}

/** Targets for an exercise added to a plan by hand. */
export const DEFAULT_PLAN_EXERCISE = { sets: 3, repMin: 8, repMax: 12, restSec: 90 } as const;

export interface PlanTemplate {
  split: PlanSplit;
  name: string;
  description: string;
  days: { name: string; exercises: TemplateExercise[] }[];
}

const ex = (
  exerciseId: string,
  sets: number,
  repMin: number,
  repMax: number,
  restSec: number,
): TemplateExercise => ({ exerciseId, sets, repMin, repMax, restSec });

export const PLAN_TEMPLATES: Record<Exclude<PlanSplit, 'custom'>, PlanTemplate> = {
  ppl: {
    split: 'ppl',
    name: 'Push Pull Legs',
    description: 'Three days you can run once or twice a week. Pressing, pulling, then legs.',
    days: [
      {
        name: 'Push',
        exercises: [
          ex('barbell-bench-press', 4, 6, 10, 150),
          ex('overhead-press', 3, 6, 10, 120),
          ex('incline-dumbbell-press', 3, 8, 12, 90),
          ex('lateral-raise', 3, 12, 15, 60),
          ex('triceps-pushdown', 3, 10, 15, 60),
          ex('overhead-triceps-extension', 2, 10, 15, 60),
        ],
      },
      {
        name: 'Pull',
        exercises: [
          ex('deadlift', 3, 4, 6, 180),
          ex('pull-up', 3, 6, 10, 120),
          ex('barbell-row', 3, 8, 10, 120),
          ex('face-pull', 3, 12, 15, 60),
          ex('barbell-curl', 3, 8, 12, 60),
          ex('hammer-curl', 2, 10, 12, 60),
        ],
      },
      {
        name: 'Legs',
        exercises: [
          ex('back-squat', 4, 6, 8, 180),
          ex('romanian-deadlift', 3, 8, 10, 150),
          ex('leg-press', 3, 10, 12, 120),
          ex('lying-leg-curl', 3, 10, 12, 90),
          ex('standing-calf-raise', 4, 10, 15, 60),
          ex('hanging-leg-raise', 3, 10, 15, 60),
        ],
      },
    ],
  },
  upper_lower: {
    split: 'upper_lower',
    name: 'Upper / Lower',
    description: 'Four days: two upper-body and two lower-body sessions a week.',
    days: [
      {
        name: 'Upper A',
        exercises: [
          ex('barbell-bench-press', 4, 6, 8, 150),
          ex('barbell-row', 4, 6, 10, 120),
          ex('overhead-press', 3, 8, 10, 120),
          ex('lat-pulldown', 3, 10, 12, 90),
          ex('dumbbell-curl', 2, 10, 12, 60),
          ex('triceps-pushdown', 2, 10, 12, 60),
        ],
      },
      {
        name: 'Lower A',
        exercises: [
          ex('back-squat', 4, 5, 8, 180),
          ex('romanian-deadlift', 3, 8, 10, 150),
          ex('leg-extension', 3, 10, 15, 60),
          ex('lying-leg-curl', 3, 10, 12, 60),
          ex('standing-calf-raise', 4, 10, 15, 60),
        ],
      },
      {
        name: 'Upper B',
        exercises: [
          ex('incline-dumbbell-press', 4, 8, 10, 120),
          ex('one-arm-dumbbell-row', 3, 8, 12, 90),
          ex('dumbbell-shoulder-press', 3, 8, 12, 90),
          ex('pull-up', 3, 6, 10, 120),
          ex('hammer-curl', 2, 10, 12, 60),
          ex('skull-crusher', 2, 10, 12, 60),
        ],
      },
      {
        name: 'Lower B',
        exercises: [
          ex('deadlift', 3, 4, 6, 180),
          ex('leg-press', 3, 10, 12, 120),
          ex('bulgarian-split-squat', 3, 8, 12, 90),
          ex('seated-leg-curl', 3, 10, 12, 60),
          ex('seated-calf-raise', 3, 12, 15, 60),
          ex('cable-crunch', 3, 10, 15, 60),
        ],
      },
    ],
  },
  bro_split: {
    split: 'bro_split',
    name: 'Bro Split',
    description: 'Five days, one muscle group each: chest, back, shoulders, arms and legs.',
    days: [
      {
        name: 'Chest',
        exercises: [
          ex('barbell-bench-press', 4, 6, 10, 150),
          ex('incline-dumbbell-press', 3, 8, 12, 90),
          ex('machine-chest-press', 3, 10, 12, 90),
          ex('cable-crossover', 3, 12, 15, 60),
          ex('chest-dip', 2, 8, 12, 90),
        ],
      },
      {
        name: 'Back',
        exercises: [
          ex('deadlift', 3, 4, 6, 180),
          ex('pull-up', 3, 6, 10, 120),
          ex('seated-cable-row', 3, 10, 12, 90),
          ex('lat-pulldown', 3, 10, 12, 90),
          ex('straight-arm-pulldown', 2, 12, 15, 60),
        ],
      },
      {
        name: 'Shoulders',
        exercises: [
          ex('overhead-press', 4, 6, 10, 120),
          ex('arnold-press', 3, 8, 12, 90),
          ex('lateral-raise', 4, 12, 15, 60),
          ex('rear-delt-fly', 3, 12, 15, 60),
          ex('face-pull', 3, 12, 15, 60),
        ],
      },
      {
        name: 'Arms',
        exercises: [
          ex('close-grip-bench-press', 3, 6, 10, 120),
          ex('barbell-curl', 3, 8, 12, 60),
          ex('skull-crusher', 3, 10, 12, 60),
          ex('incline-dumbbell-curl', 3, 10, 12, 60),
          ex('triceps-pushdown', 3, 10, 15, 60),
          ex('hammer-curl', 3, 10, 12, 60),
        ],
      },
      {
        name: 'Legs',
        exercises: [
          ex('back-squat', 4, 6, 8, 180),
          ex('leg-press', 3, 10, 12, 120),
          ex('romanian-deadlift', 3, 8, 10, 150),
          ex('leg-extension', 3, 12, 15, 60),
          ex('lying-leg-curl', 3, 10, 12, 60),
          ex('standing-calf-raise', 4, 10, 15, 60),
        ],
      },
    ],
  },
  full_body: {
    split: 'full_body',
    name: 'Full Body',
    description: 'Three whole-body sessions a week. A good start for newer lifters.',
    days: [
      {
        name: 'Full Body A',
        exercises: [
          ex('back-squat', 3, 6, 8, 150),
          ex('barbell-bench-press', 3, 6, 8, 150),
          ex('barbell-row', 3, 8, 10, 120),
          ex('lateral-raise', 2, 12, 15, 60),
          ex('crunch', 2, 15, 20, 45),
        ],
      },
      {
        name: 'Full Body B',
        exercises: [
          ex('deadlift', 3, 4, 6, 180),
          ex('overhead-press', 3, 6, 10, 120),
          ex('lat-pulldown', 3, 10, 12, 90),
          ex('walking-lunge', 2, 10, 12, 90),
          ex('dumbbell-curl', 2, 10, 12, 60),
        ],
      },
      {
        name: 'Full Body C',
        exercises: [
          ex('leg-press', 3, 10, 12, 120),
          ex('incline-dumbbell-press', 3, 8, 12, 90),
          ex('seated-cable-row', 3, 10, 12, 90),
          ex('hip-thrust', 3, 8, 12, 90),
          ex('triceps-pushdown', 2, 10, 15, 60),
        ],
      },
    ],
  },
};
