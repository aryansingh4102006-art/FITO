/**
 * AI food scanner and food diary (ARCHITECTURE.md §4.4 "Food scan", "Food log").
 *
 * The scan is a proposal: POST /scans/food returns a draft with estimated portions and nutrients.
 * Nothing is logged until the user reviews it (renaming items, changing grams, removing items) and
 * confirms it with POST /scans/food/:id/confirm. The server recomputes every saved value from the
 * draft's per-100 g estimates and the confirmed grams; it never trusts nutrient numbers from the
 * client.
 */
import { z } from 'zod';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const mealSchema = z.enum(MEALS);
export type Meal = z.infer<typeof mealSchema>;

export const MEAL_LABELS: Record<Meal, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snacks',
};

/** Policy version recorded with the AI food-photo consent. Bump when the wording changes. */
export const AI_FOOD_PHOTOS_POLICY_VERSION = '2026-12';

export const FOOD_LIMITS = {
  nameMax: 80,
  gramsMin: 1,
  gramsMax: 2000,
  itemsMax: 12,
} as const;

/**
 * Scan photo limits. The app sends a downscaled JPEG (about 1280 px, usually 150 to 400 KB); the
 * server rejects anything larger than `maxBytes` once decoded. The photo is not stored.
 */
export const FOOD_SCAN_IMAGE = {
  maxBytes: 1_500_000,
  /** Base64 length of `maxBytes`. */
  maxBase64Length: 2_000_000,
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
} as const;

export const foodImageMimeTypeSchema = z.enum(FOOD_SCAN_IMAGE.mimeTypes);

export const nutrientsSchema = z.object({
  kcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  fiberG: z.number().nonnegative(),
});

export const foodNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name for this food.')
  .max(FOOD_LIMITS.nameMax, `Keep it under ${FOOD_LIMITS.nameMax} characters.`);

export const foodGramsSchema = z
  .number()
  .int('Use whole grams.')
  .min(FOOD_LIMITS.gramsMin, `At least ${FOOD_LIMITS.gramsMin} g.`)
  .max(FOOD_LIMITS.gramsMax, `At most ${FOOD_LIMITS.gramsMax} g.`);

/** POST /scans/food. */
export const foodScanRequestSchema = z.object({
  image: z.object({
    mimeType: foodImageMimeTypeSchema,
    data: z
      .string()
      .min(100, 'The photo is empty.')
      .max(FOOD_SCAN_IMAGE.maxBase64Length, 'The photo is too large.')
      .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'The photo must be base64 encoded.'),
  }),
});
export type FoodScanRequest = z.infer<typeof foodScanRequestSchema>;

export const confidenceLevelSchema = z.enum(['high', 'medium', 'low']);
export type ConfidenceLevel = z.infer<typeof confidenceLevelSchema>;

/** How a 0..1 model confidence is shown: never as a bare number. */
export function confidenceLevelFor(confidence: number): ConfidenceLevel {
  if (confidence >= 0.75) return 'high';
  if (confidence >= 0.5) return 'medium';
  return 'low';
}

export const foodScanItemSchema = z.object({
  /** Stable within the scan ("0", "1", ...). */
  id: z.string(),
  name: z.string(),
  /** Household measure, e.g. "1 katori (about 150 g)". */
  portion: z.string(),
  grams: z.number().int().positive(),
  per100g: nutrientsSchema,
  /** For `grams`. */
  nutrients: nutrientsSchema,
  confidence: z.number().min(0).max(1),
  confidenceLevel: confidenceLevelSchema,
  /** What makes this estimate uncertain (hidden oil, portion depth, mixed dish). */
  uncertainty: z.string().nullable(),
});
export type FoodScanItem = z.infer<typeof foodScanItemSchema>;

export const foodScanResponseSchema = z.object({
  id: z.string(),
  foodDetected: z.boolean(),
  items: z.array(foodScanItemSchema),
  totals: nutrientsSchema,
  /** The lowest item confidence, or null without items. */
  overallConfidence: confidenceLevelSchema.nullable(),
  /** A short note for the whole photo, e.g. why nothing was found. */
  notes: z.string().nullable(),
  /** Drafts that are never confirmed are deleted after this. */
  expiresAt: z.iso.datetime(),
});
export type FoodScanResponse = z.infer<typeof foodScanResponseSchema>;

/** POST /scans/food/:id/confirm: the reviewed items. Items left out are not logged. */
export const confirmFoodScanRequestSchema = z.object({
  meal: mealSchema,
  localDate: z.iso.date(),
  items: z
    .array(z.object({ itemId: z.string().max(4), name: foodNameSchema, grams: foodGramsSchema }))
    .min(1, 'Keep at least one item to save this meal.')
    .max(FOOD_LIMITS.itemsMax)
    .refine((items) => new Set(items.map((i) => i.itemId)).size === items.length, {
      message: 'Each item can be saved once.',
    }),
});
export type ConfirmFoodScanRequest = z.infer<typeof confirmFoodScanRequestSchema>;

export const foodLogEntrySchema = z.object({
  id: z.string(),
  localDate: z.iso.date(),
  meal: mealSchema,
  name: z.string(),
  grams: z.number().positive(),
  nutrients: nutrientsSchema,
  source: z.enum(['ai_scan', 'manual']),
  /** Set for AI estimates. */
  confidenceLevel: confidenceLevelSchema.nullable(),
  loggedAt: z.iso.datetime(),
  /** The catalogue or custom food a manual entry was logged from; null for AI scans. */
  food: z
    .object({ source: z.enum(['catalog', 'custom']), id: z.string() })
    .nullable()
    .optional(),
  /** What the user picked, e.g. 2 x "1 roti" shown as "2 roti". Null when logged by grams only. */
  portion: z
    .object({ unit: z.string(), amount: z.number(), label: z.string() })
    .nullable()
    .optional(),
});
export type FoodLogEntry = z.infer<typeof foodLogEntrySchema>;

/** GET /food-logs?date=: one day of the diary with its totals. */
export const foodDaySchema = z.object({
  date: z.iso.date(),
  totals: nutrientsSchema,
  meals: z.object({
    breakfast: z.array(foodLogEntrySchema),
    lunch: z.array(foodLogEntrySchema),
    dinner: z.array(foodLogEntrySchema),
    snack: z.array(foodLogEntrySchema),
  }),
});
export type FoodDay = z.infer<typeof foodDaySchema>;

export const foodDayQuerySchema = z.object({ date: z.iso.date() });

/** PUT /me/consents: grant or withdraw an optional consent. */
/**
 * PUT /me/consents: grant (true) or withdraw (false) optional consents. Send at least one.
 * `storeBodyPhotos` covers keeping private progress photos; withdrawing it deletes them.
 */
export const updateConsentsRequestSchema = z
  .object({
    aiFoodPhotos: z.boolean().optional(),
    aiBodyPhotos: z.boolean().optional(),
    storeBodyPhotos: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.aiFoodPhotos !== undefined ||
      v.aiBodyPhotos !== undefined ||
      v.storeBodyPhotos !== undefined,
    'Send at least one consent.',
  );
export type UpdateConsentsRequest = z.infer<typeof updateConsentsRequestSchema>;

/** A sensible default meal for the time of day (local hour, 0 to 23). */
export function mealForHour(hour: number): Meal {
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 16) return 'lunch';
  if (hour >= 16 && hour < 19) return 'snack';
  return 'dinner';
}
