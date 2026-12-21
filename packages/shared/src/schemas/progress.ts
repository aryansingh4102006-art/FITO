/**
 * Progress and analytics contracts (ARCHITECTURE.md §4.4 "Body", "Progress").
 *
 * Nothing here duplicates logged data: training analytics are computed from `workout_sessions`
 * and `exercise_records`, nutrition trends from `food_log_entries` and `nutrition_targets`, and
 * body trends from `body_measurements`. The server computes every number; the app only draws it.
 */
import { z } from 'zod';
import { BODY_LIMITS } from './profile';
import { personalRecordSchema } from './training';

// ---------------------------------------------------------------------------------------------
// Body measurements

export const BODY_SITES = ['chest', 'waist', 'hips', 'arms', 'thighs', 'calves'] as const;
export const bodySiteSchema = z.enum(BODY_SITES);
export type BodySite = z.infer<typeof bodySiteSchema>;

export const BODY_SITE_LABELS: Record<BodySite, string> = {
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  arms: 'Arms',
  thighs: 'Thighs',
  calves: 'Calves',
};

export const MEASUREMENT_LIMITS = {
  circumferenceCm: { min: 10, max: 250 },
  bodyFatPct: { min: 2, max: 75 },
  /** Entries may be logged for days up to this far back. */
  backfillDays: 730,
  historyPageSize: 30,
} as const;

const weightKgSchema = z
  .number()
  .min(
    BODY_LIMITS.weightKg.min,
    `Enter a weight between ${BODY_LIMITS.weightKg.min} and ${BODY_LIMITS.weightKg.max} kg.`,
  )
  .max(
    BODY_LIMITS.weightKg.max,
    `Enter a weight between ${BODY_LIMITS.weightKg.min} and ${BODY_LIMITS.weightKg.max} kg.`,
  );

const circumferenceSchema = z
  .number()
  .min(MEASUREMENT_LIMITS.circumferenceCm.min, 'Enter a measurement between 10 and 250 cm.')
  .max(MEASUREMENT_LIMITS.circumferenceCm.max, 'Enter a measurement between 10 and 250 cm.');

const bodyFatSchema = z
  .number()
  .min(MEASUREMENT_LIMITS.bodyFatPct.min, 'Enter a body-fat percentage between 2 and 75.')
  .max(MEASUREMENT_LIMITS.bodyFatPct.max, 'Enter a body-fat percentage between 2 and 75.');

export const circumferencesInputSchema = z.object({
  chest: circumferenceSchema.optional(),
  waist: circumferenceSchema.optional(),
  hips: circumferenceSchema.optional(),
  arms: circumferenceSchema.optional(),
  thighs: circumferenceSchema.optional(),
  calves: circumferenceSchema.optional(),
});
export type CircumferencesInput = z.infer<typeof circumferencesInputSchema>;

const hasAnyValue = (v: {
  weightKg?: number;
  bodyFatPct?: number;
  circumferencesCm?: CircumferencesInput;
}) =>
  v.weightKg !== undefined ||
  v.bodyFatPct !== undefined ||
  Object.values(v.circumferencesCm ?? {}).some((n) => n !== undefined);

const measurementValuesSchema = z.object({
  weightKg: weightKgSchema.optional(),
  bodyFatPct: bodyFatSchema.optional(),
  circumferencesCm: circumferencesInputSchema.optional(),
});

const AT_LEAST_ONE = 'Enter at least one measurement.';

/**
 * POST /body/measurements: values for one day. Merged into that day's entry when one exists,
 * so logging weight in the morning and a tape measure later gives one row.
 */
export const logMeasurementRequestSchema = measurementValuesSchema
  .extend({ localDate: z.iso.date() })
  .refine(hasAnyValue, AT_LEAST_ONE);
export type LogMeasurementRequest = z.infer<typeof logMeasurementRequestSchema>;

/** PUT /body/measurements/:id: replaces the entry's values (omitted values are removed). */
export const replaceMeasurementRequestSchema = measurementValuesSchema.refine(
  hasAnyValue,
  AT_LEAST_ONE,
);
export type ReplaceMeasurementRequest = z.infer<typeof replaceMeasurementRequestSchema>;

export const bodyMeasurementSchema = z.object({
  id: z.string(),
  localDate: z.iso.date(),
  measuredAt: z.iso.datetime(),
  weightKg: z.number().nullable(),
  bodyFatPct: z.number().nullable(),
  circumferencesCm: z.object({
    chest: z.number().nullable(),
    waist: z.number().nullable(),
    hips: z.number().nullable(),
    arms: z.number().nullable(),
    thighs: z.number().nullable(),
    calves: z.number().nullable(),
  }),
  source: z.enum(['manual', 'device']),
});
export type BodyMeasurement = z.infer<typeof bodyMeasurementSchema>;

export const measurementHistoryQuerySchema = z.object({
  cursor: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}_[a-f0-9]{24}$/)
    .optional(),
});

export const measurementHistorySchema = z.object({
  items: z.array(bodyMeasurementSchema),
  nextCursor: z.string().nullable(),
});
export type MeasurementHistory = z.infer<typeof measurementHistorySchema>;

// ---------------------------------------------------------------------------------------------
// Goals

/** PUT /progress/goals. `weightKg: null` clears the weight goal. */
export const setGoalsRequestSchema = z.object({ weightKg: weightKgSchema.nullable() });
export type SetGoalsRequest = z.infer<typeof setGoalsRequestSchema>;

export const WEIGHT_MILESTONES = [25, 50, 75, 100] as const;

export const weightGoalProgressSchema = z.object({
  targetKg: z.number(),
  startKg: z.number(),
  startDate: z.iso.date(),
  currentKg: z.number().nullable(),
  direction: z.enum(['lose', 'gain']),
  /** 0..100: how much of the distance from start to target is covered. */
  progressPct: z.number().min(0).max(100),
  /** Kilograms still to go (0 once reached). */
  remainingKg: z.number().nonnegative(),
  reachedOn: z.iso.date().nullable(),
  milestones: z.array(
    z.object({
      pct: z.number().int(),
      weightKg: z.number(),
      reachedOn: z.iso.date().nullable(),
    }),
  ),
});
export type WeightGoalProgress = z.infer<typeof weightGoalProgressSchema>;

export const goalsResponseSchema = z.object({ weight: weightGoalProgressSchema.nullable() });
export type GoalsResponse = z.infer<typeof goalsResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Body progress (GET /progress/body)

export const datedValueSchema = z.object({ localDate: z.iso.date(), value: z.number() });
export type DatedValue = z.infer<typeof datedValueSchema>;

export const BODY_HISTORY_DAYS = 730;

export const bodyProgressSchema = z.object({
  localDate: z.iso.date(),
  /** One point per day (that day's latest entry), oldest first, the last two years. */
  weight: z.array(datedValueSchema),
  bodyFatPct: z.array(datedValueSchema),
  measurements: z.object({
    chest: z.array(datedValueSchema),
    waist: z.array(datedValueSchema),
    hips: z.array(datedValueSchema),
    arms: z.array(datedValueSchema),
    thighs: z.array(datedValueSchema),
    calves: z.array(datedValueSchema),
  }),
  goal: weightGoalProgressSchema.nullable(),
});
export type BodyProgress = z.infer<typeof bodyProgressSchema>;

// ---------------------------------------------------------------------------------------------
// Training progress (GET /progress/training)

const trainingBucketSchema = z.object({
  /** Monday of the week, or the first of the month. */
  start: z.iso.date(),
  sessions: z.number().int().nonnegative(),
  activeDays: z.number().int().nonnegative(),
  volumeKg: z.number().nonnegative(),
  sets: z.number().int().nonnegative(),
  durationSec: z.number().int().nonnegative(),
});
export type TrainingBucket = z.infer<typeof trainingBucketSchema>;

export const TRAINING_PROGRESS_WEEKS = 26;
export const TRAINING_PROGRESS_MONTHS = 12;
export const CONSISTENCY_WEEKS = 12;
export const MUSCLE_WINDOW_DAYS = 28;

export const trainingProgressSchema = z.object({
  localDate: z.iso.date(),
  /** Training days a week from the profile, or null when not set. */
  weeklyTarget: z.number().int().min(1).max(7).nullable(),
  /** Oldest first; the last entry is the current week. */
  weeks: z.array(trainingBucketSchema).length(TRAINING_PROGRESS_WEEKS),
  /** Oldest first; the last entry is the current month. */
  months: z.array(trainingBucketSchema).length(TRAINING_PROGRESS_MONTHS),
  /** The last 12 complete weeks (the current one is excluded until it is over). */
  consistency: z.object({
    weeks: z.number().int().positive(),
    weeksTrained: z.number().int().nonnegative(),
    weeksOnTarget: z.number().int().nonnegative(),
    pct: z.number().min(0).max(100),
  }),
  streakWeeks: z.number().int().nonnegative(),
  bestStreakWeeks: z.number().int().nonnegative(),
  /** Working sets per primary muscle over the last 28 days, most first. */
  muscleSets: z.array(z.object({ muscle: z.string(), label: z.string(), sets: z.number().int() })),
  totals: z.object({
    sessions: z.number().int().nonnegative(),
    volumeKg: z.number().nonnegative(),
    durationSec: z.number().int().nonnegative(),
  }),
});
export type TrainingProgress = z.infer<typeof trainingProgressSchema>;

// ---------------------------------------------------------------------------------------------
// Strength (GET /progress/strength)

export const strengthProgressSchema = z.object({
  exercises: z.array(
    z.object({
      exerciseId: z.string(),
      name: z.string(),
      muscle: z.string(),
      /** Bodyweight exercises are tracked by reps instead of load. */
      tracking: z.enum(['load', 'reps']),
      sessions: z.number().int().positive(),
      lastLocalDate: z.iso.date(),
      bestE1rmKg: z.number().nullable(),
      bestWeightKg: z.number().nullable(),
      bestReps: z.number().int().nullable(),
      /** The last 12 sessions' best e1RM (or top reps for bodyweight), oldest first. */
      trend: z.array(datedValueSchema),
      /** Change from the first to the last trend point, in percent; null with < 2 points. */
      changePct: z.number().nullable(),
    }),
  ),
});
export type StrengthProgress = z.infer<typeof strengthProgressSchema>;

// ---------------------------------------------------------------------------------------------
// Nutrition trends (GET /progress/nutrition?days=)

export const NUTRITION_TREND_DAYS = [7, 30, 90] as const;

export const nutritionTrendQuerySchema = z.object({
  days: z
    .enum(['7', '30', '90'])
    .default('30')
    .transform((d) => Number(d) as (typeof NUTRITION_TREND_DAYS)[number]),
});

const macrosSchema = z.object({
  kcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
});
export type Macros = z.infer<typeof macrosSchema>;

/** A day is "on target" when calories land within this fraction of the target. */
export const KCAL_TOLERANCE = 0.1;
/** Protein counts as hit at this share of the target or more. */
export const PROTEIN_HIT_SHARE = 0.9;

export const nutritionTrendSchema = z.object({
  localDate: z.iso.date(),
  /** Oldest first, one entry per day including today. */
  days: z.array(
    macrosSchema.extend({
      localDate: z.iso.date(),
      entries: z.number().int().nonnegative(),
      target: macrosSchema.nullable(),
    }),
  ),
  /** Averages over the days with at least one entry; null when nothing was logged. */
  averages: macrosSchema.nullable(),
  adherence: z.object({
    loggedDays: z.number().int().nonnegative(),
    kcalOnTargetDays: z.number().int().nonnegative(),
    proteinHitDays: z.number().int().nonnegative(),
    /** Days that had a target, among the logged ones. */
    daysWithTarget: z.number().int().nonnegative(),
  }),
});
export type NutritionTrend = z.infer<typeof nutritionTrendSchema>;

// ---------------------------------------------------------------------------------------------
// Achievements and records (GET /progress/achievements)

export const ACHIEVEMENT_CATEGORIES = [
  'training',
  'consistency',
  'strength',
  'nutrition',
  'body',
] as const;
export const achievementCategorySchema = z.enum(ACHIEVEMENT_CATEGORIES);
export type AchievementCategory = z.infer<typeof achievementCategorySchema>;

export const achievementSchema = z.object({
  id: z.string(),
  category: achievementCategorySchema,
  title: z.string(),
  description: z.string(),
  achieved: z.boolean(),
  achievedOn: z.iso.date().nullable(),
  progress: z.object({ current: z.number().nonnegative(), target: z.number().positive() }),
});
export type Achievement = z.infer<typeof achievementSchema>;

const recordAtSchema = z.object({ value: z.number(), localDate: z.iso.date() });

export const achievementsResponseSchema = z.object({
  achievements: z.array(achievementSchema),
  /** All-time bests per exercise, most recently set first. */
  records: z.array(
    z.object({
      exerciseId: z.string(),
      name: z.string(),
      e1rmKg: recordAtSchema.nullable(),
      weightKg: recordAtSchema.extend({ reps: z.number().int() }).nullable(),
      reps: recordAtSchema.nullable(),
      volumeKg: recordAtSchema.nullable(),
    }),
  ),
  /** Newest first. */
  recentPrs: z
    .array(personalRecordSchema.extend({ localDate: z.iso.date(), sessionId: z.string() }))
    .max(20),
});
export type AchievementsResponse = z.infer<typeof achievementsResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Progress photos (private)

export const PHOTO_POSES = ['front', 'side', 'back'] as const;
export const photoPoseSchema = z.enum(PHOTO_POSES);
export type PhotoPose = z.infer<typeof photoPoseSchema>;

export const PHOTO_POSE_LABELS: Record<PhotoPose, string> = {
  front: 'Front',
  side: 'Side',
  back: 'Back',
};

/** Policy version recorded with the progress-photo storage consent. */
export const STORE_BODY_PHOTOS_POLICY_VERSION = '2026-12';

/**
 * The app sends a re-encoded JPEG (long edge 1440 px) and a small thumbnail (360 px). The server
 * checks both are real JPEGs, strips any metadata segments again, encrypts and stores them.
 */
export const PROGRESS_PHOTO_LIMITS = {
  maxBytes: 1_500_000,
  maxBase64Length: 2_000_000,
  thumbMaxBytes: 150_000,
  thumbMaxBase64Length: 200_000,
  maxPhotos: 500,
  pageSize: 30,
  backfillDays: 730,
} as const;

const base64 = (max: number) =>
  z
    .string()
    .min(100, 'The photo is empty.')
    .max(max, 'The photo is too large.')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'The photo must be base64 encoded.');

export const uploadProgressPhotoRequestSchema = z.object({
  pose: photoPoseSchema,
  localDate: z.iso.date(),
  image: z.object({
    mimeType: z.literal('image/jpeg'),
    data: base64(PROGRESS_PHOTO_LIMITS.maxBase64Length),
  }),
  thumbnail: z.object({
    mimeType: z.literal('image/jpeg'),
    data: base64(PROGRESS_PHOTO_LIMITS.thumbMaxBase64Length),
  }),
});
export type UploadProgressPhotoRequest = z.infer<typeof uploadProgressPhotoRequestSchema>;

export const progressPhotoSchema = z.object({
  id: z.string(),
  pose: photoPoseSchema,
  localDate: z.iso.date(),
  createdAt: z.iso.datetime(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type ProgressPhoto = z.infer<typeof progressPhotoSchema>;

export const progressPhotoListQuerySchema = z.object({
  cursor: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}_[a-f0-9]{24}$/)
    .optional(),
  pose: photoPoseSchema.optional(),
});

export const progressPhotoListSchema = z.object({
  photos: z.array(progressPhotoSchema),
  nextCursor: z.string().nullable(),
  /** All of the user's photos, for every pose. */
  total: z.number().int().nonnegative(),
});
export type ProgressPhotoList = z.infer<typeof progressPhotoListSchema>;

export const photoVariantSchema = z.enum(['thumb', 'full']);
export type PhotoVariant = z.infer<typeof photoVariantSchema>;

export const progressPhotoImageQuerySchema = z.object({
  variant: photoVariantSchema.default('thumb'),
});

/** The decrypted image, only ever sent to its owner, over an authenticated request. */
export const progressPhotoImageSchema = z.object({
  id: z.string(),
  variant: photoVariantSchema,
  mimeType: z.literal('image/jpeg'),
  data: z.string(),
});
export type ProgressPhotoImage = z.infer<typeof progressPhotoImageSchema>;
