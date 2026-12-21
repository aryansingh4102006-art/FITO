import { z } from 'zod';

export const sexSchema = z.enum(['male', 'female']);
export type Sex = z.infer<typeof sexSchema>;

export const fitnessGoalSchema = z.enum([
  'lose_fat',
  'build_muscle',
  'recomp',
  'maintain',
  'strength',
]);
export type FitnessGoal = z.infer<typeof fitnessGoalSchema>;

export const activityLevelSchema = z.enum([
  'sedentary',
  'light',
  'moderate',
  'active',
  'very_active',
]);
export type ActivityLevel = z.infer<typeof activityLevelSchema>;

export const experienceLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>;

/** FITO is not offered to users under 16 (see ARCHITECTURE.md §8). */
export const MIN_USER_AGE = 16;

/** Plausible ranges, shared by onboarding validation and the calculator. Metric, as stored. */
export const BODY_LIMITS = {
  weightKg: { min: 30, max: 300 },
  heightCm: { min: 120, max: 230 },
  ageYears: { min: MIN_USER_AGE, max: 100 },
} as const;

/** Inputs required by the energy and macro calculator. Ranges reject implausible values. */
export const energyProfileSchema = z.object({
  weightKg: z.number().min(BODY_LIMITS.weightKg.min).max(BODY_LIMITS.weightKg.max),
  heightCm: z.number().min(BODY_LIMITS.heightCm.min).max(BODY_LIMITS.heightCm.max),
  ageYears: z.number().int().min(BODY_LIMITS.ageYears.min).max(BODY_LIMITS.ageYears.max),
  /** Optional: when omitted, the calculator uses the midpoint of the two Mifflin–St Jeor constants. */
  sex: sexSchema.optional(),
  activityLevel: activityLevelSchema,
  goal: fitnessGoalSchema,
});
export type EnergyProfile = z.infer<typeof energyProfileSchema>;
