/**
 * Achievements are computed from what the user has logged, every time: nothing is awarded or
 * stored separately, so deleting a workout or a meal can never leave a badge that no longer holds.
 * Each one is dated by the day its threshold was first reached.
 */
import { addLocalDays, mondayOf } from '../dates';
import type { Achievement, AchievementCategory } from '../schemas/progress';

export interface AchievementFacts {
  /** One date per workout, ascending. */
  sessionDates: readonly string[];
  /** Volume of each workout, aligned with `sessionDates`. */
  sessionVolumesKg: readonly number[];
  /** One date per personal record, ascending. */
  prDates: readonly string[];
  /** Distinct days with at least one food entry, ascending. */
  foodDays: readonly string[];
  /** Distinct days with a logged weight, ascending. */
  weightDays: readonly string[];
  /** Distinct days with a tape measurement, ascending. */
  measurementDays: readonly string[];
  /** One date per progress photo, ascending. */
  photoDates: readonly string[];
  /** Null when there is no weight goal or it has not been reached. */
  goalReachedOn: string | null;
}

interface Definition {
  id: string;
  category: AchievementCategory;
  title: string;
  description: string;
  target: number;
  /** The facts' series this threshold counts; the Nth entry dates the achievement. */
  evaluate: (facts: AchievementFacts, target: number) => { current: number; on: string | null };
}

const nth = (dates: readonly string[], target: number) => ({
  current: Math.min(dates.length, target),
  on: dates.length >= target ? (dates[target - 1] ?? null) : null,
});

const cumulative = (facts: AchievementFacts, target: number) => {
  let total = 0;
  for (let i = 0; i < facts.sessionVolumesKg.length; i++) {
    total += facts.sessionVolumesKg[i] ?? 0;
    if (total >= target) return { current: target, on: facts.sessionDates[i] ?? null };
  }
  return { current: Math.round(total), on: null };
};

/** Consecutive Monday-first weeks with a workout; dated by the week that completed the run. */
const streak = (facts: AchievementFacts, target: number) => {
  const mondays = [...new Set(facts.sessionDates.map(mondayOf))].sort();
  let run = 0;
  let best = 0;
  let previous: string | null = null;
  for (const monday of mondays) {
    run = previous !== null && addLocalDays(previous, 7) === monday ? run + 1 : 1;
    best = Math.max(best, run);
    previous = monday;
    if (run >= target) return { current: target, on: monday };
  }
  return { current: best, on: null };
};

const count =
  (pick: (f: AchievementFacts) => readonly string[]) => (f: AchievementFacts, target: number) =>
    nth(pick(f), target);

const workouts = count((f) => f.sessionDates);
const prs = count((f) => f.prDates);
const food = count((f) => f.foodDays);
const weighIns = count((f) => f.weightDays);

export const ACHIEVEMENTS: readonly Definition[] = [
  {
    id: 'first-workout',
    category: 'training',
    title: 'First rep',
    description: 'Log your first workout.',
    target: 1,
    evaluate: workouts,
  },
  {
    id: 'workouts-10',
    category: 'training',
    title: 'Getting serious',
    description: 'Log 10 workouts.',
    target: 10,
    evaluate: workouts,
  },
  {
    id: 'workouts-25',
    category: 'training',
    title: 'Regular',
    description: 'Log 25 workouts.',
    target: 25,
    evaluate: workouts,
  },
  {
    id: 'workouts-50',
    category: 'training',
    title: 'Half century',
    description: 'Log 50 workouts.',
    target: 50,
    evaluate: workouts,
  },
  {
    id: 'workouts-100',
    category: 'training',
    title: 'Centurion',
    description: 'Log 100 workouts.',
    target: 100,
    evaluate: workouts,
  },
  {
    id: 'streak-4',
    category: 'consistency',
    title: 'Habit forming',
    description: 'Train at least once a week for 4 weeks in a row.',
    target: 4,
    evaluate: streak,
  },
  {
    id: 'streak-12',
    category: 'consistency',
    title: 'Locked in',
    description: 'Train every week for 12 weeks in a row.',
    target: 12,
    evaluate: streak,
  },
  {
    id: 'streak-26',
    category: 'consistency',
    title: 'Half a year strong',
    description: 'Train every week for 26 weeks in a row.',
    target: 26,
    evaluate: streak,
  },
  {
    id: 'first-pr',
    category: 'strength',
    title: 'New best',
    description: 'Set your first personal record.',
    target: 1,
    evaluate: prs,
  },
  {
    id: 'prs-10',
    category: 'strength',
    title: 'Record breaker',
    description: 'Set 10 personal records.',
    target: 10,
    evaluate: prs,
  },
  {
    id: 'prs-50',
    category: 'strength',
    title: 'Unstoppable',
    description: 'Set 50 personal records.',
    target: 50,
    evaluate: prs,
  },
  {
    id: 'volume-10t',
    category: 'strength',
    title: '10 tonnes',
    description: 'Lift 10,000 kg in total.',
    target: 10_000,
    evaluate: cumulative,
  },
  {
    id: 'volume-100t',
    category: 'strength',
    title: '100 tonnes',
    description: 'Lift 100,000 kg in total.',
    target: 100_000,
    evaluate: cumulative,
  },
  {
    id: 'volume-1000t',
    category: 'strength',
    title: 'Thousand tonnes',
    description: 'Lift 1,000,000 kg in total.',
    target: 1_000_000,
    evaluate: cumulative,
  },
  {
    id: 'food-first',
    category: 'nutrition',
    title: 'Food diary',
    description: 'Log food on your first day.',
    target: 1,
    evaluate: food,
  },
  {
    id: 'food-7',
    category: 'nutrition',
    title: 'Week of meals',
    description: 'Log food on 7 different days.',
    target: 7,
    evaluate: food,
  },
  {
    id: 'food-30',
    category: 'nutrition',
    title: 'Mindful eater',
    description: 'Log food on 30 different days.',
    target: 30,
    evaluate: food,
  },
  {
    id: 'weigh-in-first',
    category: 'body',
    title: 'On the scale',
    description: 'Log your weight.',
    target: 1,
    evaluate: weighIns,
  },
  {
    id: 'weigh-ins-10',
    category: 'body',
    title: 'Tracking the trend',
    description: 'Log your weight on 10 different days.',
    target: 10,
    evaluate: weighIns,
  },
  {
    id: 'measurements-first',
    category: 'body',
    title: 'Tape measure',
    description: 'Log your body measurements.',
    target: 1,
    evaluate: count((f) => f.measurementDays),
  },
  {
    id: 'photo-first',
    category: 'body',
    title: 'Picture this',
    description: 'Add your first progress photo.',
    target: 1,
    evaluate: count((f) => f.photoDates),
  },
  {
    id: 'goal-reached',
    category: 'body',
    title: 'Goal reached',
    description: 'Reach your weight goal.',
    target: 1,
    evaluate: (f) => ({ current: f.goalReachedOn ? 1 : 0, on: f.goalReachedOn }),
  },
];

/** Every achievement with its state, in catalogue order (grouped by category). */
export function evaluateAchievements(facts: AchievementFacts): Achievement[] {
  return ACHIEVEMENTS.map((d) => {
    const { current, on } = d.evaluate(facts, d.target);
    return {
      id: d.id,
      category: d.category,
      title: d.title,
      description: d.description,
      achieved: on !== null,
      achievedOn: on,
      progress: { current: Math.min(current, d.target), target: d.target },
    };
  });
}
