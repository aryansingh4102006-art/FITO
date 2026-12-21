import { calculateNutritionTargets, type DashboardSummary } from '@fito/shared';
import { addDays, toLocalDate, weekOf } from '@/lib/dates';

/**
 * DEVELOPMENT-ONLY design preview.
 *
 * No real user data exists before accounts (Phase 1), logging (Phases 2–3) and the analytics endpoint
 * (Phase 6). To review the dashboard design, development builds render this clearly labelled sample.
 * Release builds never use it (see useDashboardSummary). The calorie and macro targets are
 * computed by the real shared calculator for a sample profile, not hard-coded.
 */
export const PREVIEW_PROFILE = {
  weightKg: 82.4,
  heightCm: 180,
  ageYears: 28,
  sex: 'male',
  activityLevel: 'moderate',
  goal: 'build_muscle',
} as const;

export function buildPreviewSummary(today: Date): DashboardSummary {
  const targets = calculateNutritionTargets(PREVIEW_PROFILE);
  const trainedOffsets = new Set([0, 1, 3]); // Mon, Tue, Thu
  const todayIndex = (today.getDay() + 6) % 7;

  return {
    localDate: toLocalDate(today),
    nutrition: {
      targetKcal: targets.kcal,
      consumedKcal: Math.round(targets.kcal * 0.62),
      protein: { consumedG: Math.round(targets.proteinG * 0.7), targetG: targets.proteinG },
      carbs: { consumedG: Math.round(targets.carbsG * 0.58), targetG: targets.carbsG },
      fat: { consumedG: Math.round(targets.fatG * 0.55), targetG: targets.fatG },
    },
    todayWorkout: {
      name: 'Upper Power',
      focus: ['Chest', 'Back', 'Shoulders'],
      exerciseCount: 6,
      estimatedMinutes: 55,
    },
    week: weekOf(today).map((d, i) => ({
      localDate: toLocalDate(d),
      trained: i < todayIndex && trainedOffsets.has(i),
    })),
    streakDays: 12,
    bodyWeight: { currentKg: PREVIEW_PROFILE.weightKg, change30dKg: 1.3 },
    weeklyVolumeKg: 18_420,
    personalRecords: [
      {
        exerciseName: 'Barbell Bench Press',
        estimatedOneRepMaxKg: 112.5,
        achievedOn: toLocalDate(addDays(today, -2)),
      },
      {
        exerciseName: 'Romanian Deadlift',
        estimatedOneRepMaxKg: 165,
        achievedOn: toLocalDate(addDays(today, -5)),
      },
    ],
  };
}
