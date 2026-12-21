import { z } from 'zod';

const macroProgressSchema = z.object({
  consumedG: z.number().nonnegative(),
  targetG: z.number().nonnegative(),
});

/** Aggregates the Home dashboard renders. Served by GET /api/v1/analytics/summary (Phase 6). */
export const dashboardSummarySchema = z.object({
  localDate: z.iso.date(),
  nutrition: z.object({
    targetKcal: z.number().int().positive(),
    consumedKcal: z.number().nonnegative(),
    protein: macroProgressSchema,
    carbs: macroProgressSchema,
    fat: macroProgressSchema,
  }),
  todayWorkout: z
    .object({
      name: z.string().min(1),
      focus: z.array(z.string()).max(4),
      exerciseCount: z.number().int().positive(),
      estimatedMinutes: z.number().int().positive(),
    })
    .nullable(),
  /** Monday-first, 7 entries: whether a workout was completed that day. */
  week: z.array(z.object({ localDate: z.iso.date(), trained: z.boolean() })).length(7),
  streakDays: z.number().int().nonnegative(),
  bodyWeight: z
    .object({
      currentKg: z.number().positive(),
      change30dKg: z.number(),
    })
    .nullable(),
  weeklyVolumeKg: z.number().nonnegative(),
  personalRecords: z
    .array(
      z.object({
        exerciseName: z.string(),
        estimatedOneRepMaxKg: z.number().positive(),
        achievedOn: z.iso.date(),
      }),
    )
    .max(3),
});
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;
