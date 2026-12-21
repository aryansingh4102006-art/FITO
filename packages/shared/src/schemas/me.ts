/**
 * The signed-in user's profile: onboarding answers, preferences and consents (PATCH /me), and the
 * nutrition targets calculated from them (GET /me). Body values are always metric here; apps
 * convert for display only.
 */
import { z } from 'zod';
import { authUserSchema } from './auth';
import {
  activityLevelSchema,
  BODY_LIMITS,
  experienceLevelSchema,
  fitnessGoalSchema,
  sexSchema,
} from './profile';

export const unitSystemSchema = z.enum(['metric', 'imperial']);

export const dietPreferenceSchema = z.enum(['non_vegetarian', 'eggetarian', 'vegetarian', 'vegan']);
export type DietPreference = z.infer<typeof dietPreferenceSchema>;

export const equipmentSchema = z.enum([
  'full_gym',
  'barbell',
  'dumbbell',
  'kettlebell',
  'machine',
  'cable',
  'bench',
  'pull_up_bar',
  'resistance_band',
  'bodyweight',
]);
export type Equipment = z.infer<typeof equipmentSchema>;

/** Body areas to train around. Not a diagnosis: used later to steer exercise choice. */
export const injuryAreaSchema = z.enum([
  'neck',
  'shoulder',
  'elbow',
  'wrist',
  'upper_back',
  'lower_back',
  'hip',
  'knee',
  'ankle',
]);
export type InjuryArea = z.infer<typeof injuryAreaSchema>;

/** The most common food allergens. */
export const allergySchema = z.enum([
  'peanuts',
  'tree_nuts',
  'dairy',
  'eggs',
  'gluten',
  'soy',
  'fish',
  'shellfish',
  'sesame',
]);
export type Allergy = z.infer<typeof allergySchema>;

export const SESSION_MINUTES_OPTIONS = [30, 45, 60, 75, 90] as const;
export const TRAINING_DAYS = { min: 1, max: 7 } as const;
export const MEALS_PER_DAY = { min: 2, max: 6 } as const;
export const DISPLAY_NAME_MAX = 40;
export const LIMITATIONS_NOTE_MAX = 280;

/** Version of the health-data consent text shown in onboarding. Bump when the text changes. */
export const HEALTH_DATA_POLICY_VERSION = '2026-12';

/** A list of distinct enum values, at most `max`. */
function distinct<T extends z.ZodEnum>(item: T, max: number) {
  return z
    .array(item)
    .max(max)
    .refine((values) => new Set(values).size === values.length, 'Each option can appear once.');
}

// Control characters never belong in user-entered text; a free-text note may contain line breaks.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/;

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Tell us what to call you.')
  .max(DISPLAY_NAME_MAX, `Use at most ${DISPLAY_NAME_MAX} characters.`)
  .refine((value) => !CONTROL_CHARS.test(value), 'Use letters, numbers and punctuation only.');

export const timeZoneSchema = z.string().min(1).max(64).refine(isTimeZone, 'Unknown time zone.');

const range = (limits: { min: number; max: number }, label: string, unit: string) =>
  z
    .number({ error: `Enter your ${label}.` })
    .min(limits.min, `Enter a ${label} between ${limits.min} and ${limits.max} ${unit}.`)
    .max(limits.max, `Enter a ${label} between ${limits.min} and ${limits.max} ${unit}.`);

/** About you and your body. `sex: null` means "prefer not to say". */
export const profileSectionSchema = z.object({
  displayName: displayNameSchema,
  ageYears: range(BODY_LIMITS.ageYears, 'age', 'years').int('Enter your age in whole years.'),
  sex: sexSchema.nullable(),
  heightCm: range(BODY_LIMITS.heightCm, 'height', 'cm'),
  weightKg: range(BODY_LIMITS.weightKg, 'weight', 'kg'),
  /** IANA zone of the device, e.g. "Asia/Kolkata". Defines the user's calendar day. */
  timeZone: timeZoneSchema,
});
export type ProfileSection = z.infer<typeof profileSectionSchema>;

export const fitnessSectionSchema = z.object({
  goal: fitnessGoalSchema,
  experience: experienceLevelSchema,
  activityLevel: activityLevelSchema,
  trainingDaysPerWeek: z.number().int().min(TRAINING_DAYS.min).max(TRAINING_DAYS.max),
  sessionMinutes: z
    .number()
    .int()
    .refine(
      (value) => (SESSION_MINUTES_OPTIONS as readonly number[]).includes(value),
      'Choose a session length.',
    ),
  equipment: distinct(equipmentSchema, equipmentSchema.options.length).min(
    1,
    'Choose at least one option.',
  ),
  injuries: distinct(injuryAreaSchema, injuryAreaSchema.options.length),
  limitationsNote: z
    .string()
    .trim()
    .max(LIMITATIONS_NOTE_MAX, `Use at most ${LIMITATIONS_NOTE_MAX} characters.`)
    .refine((value) => !CONTROL_CHARS_EXCEPT_NEWLINE.test(value), 'Remove special characters.')
    .optional(),
});
export type FitnessSection = z.infer<typeof fitnessSectionSchema>;

export const dietSectionSchema = z.object({
  preference: dietPreferenceSchema,
  allergies: distinct(allergySchema, allergySchema.options.length),
  mealsPerDay: z.number().int().min(MEALS_PER_DAY.min).max(MEALS_PER_DAY.max),
});
export type DietSection = z.infer<typeof dietSectionSchema>;

export const preferencesSectionSchema = z.object({ units: unitSystemSchema });
export type PreferencesSection = z.infer<typeof preferencesSectionSchema>;

/**
 * PATCH /me. Every section is optional, and a section that is sent replaces the stored one.
 * Profile, fitness and diet answers are health information: the server stores them only once
 * `consents.healthData` has been granted, in this request or earlier.
 */
export const updateMeRequestSchema = z
  .object({
    profile: profileSectionSchema.optional(),
    fitness: fitnessSectionSchema.optional(),
    diet: dietSectionSchema.optional(),
    preferences: preferencesSectionSchema.optional(),
    consents: z.object({ healthData: z.literal(true) }).optional(),
  })
  .refine((body) => Object.values(body).some((section) => section !== undefined), {
    message: 'Send at least one section to update.',
  });
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

/** The active daily targets, and how they were worked out. */
export const nutritionTargetsViewSchema = z.object({
  effectiveFrom: z.iso.date(),
  method: z.enum(['calculated', 'manual', 'diet_plan']),
  kcal: z.number().int().positive(),
  proteinG: z.number().int().nonnegative(),
  carbsG: z.number().int().nonnegative(),
  fatG: z.number().int().nonnegative(),
  inputs: z
    .object({
      weightKg: z.number().positive(),
      bmr: z.number().positive(),
      tdee: z.number().positive(),
      goalAdjustmentPct: z.number(),
      flooredToMinimum: z.boolean(),
    })
    .nullable(),
});
export type NutritionTargetsView = z.infer<typeof nutritionTargetsViewSchema>;

const consentViewSchema = z.object({ grantedAt: z.iso.datetime(), policyVersion: z.string() });

/** GET and PATCH /me. Sections are null until answered. */
export const meResponseSchema = z.object({
  user: authUserSchema,
  profile: profileSectionSchema
    .omit({ weightKg: true })
    .extend({ weightKg: z.number().positive().nullable() })
    .nullable(),
  fitness: fitnessSectionSchema.nullable(),
  diet: dietSectionSchema.nullable(),
  preferences: preferencesSectionSchema,
  consents: z.object({
    healthData: consentViewSchema.nullable(),
    /** AI analysis of food photos (the food scanner). Optional; can be withdrawn. */
    aiFoodPhotos: consentViewSchema.nullable().optional(),
    /** AI body scanner: photos analysed by the AI provider, separate from keeping photos. */
    aiBodyPhotos: consentViewSchema.nullable().optional(),
    /** Keeping private progress photos. Optional; withdrawing deletes them. */
    storeBodyPhotos: consentViewSchema.nullable().optional(),
  }),
  targets: nutritionTargetsViewSchema.nullable(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;
