/**
 * Food database and manual logging (ARCHITECTURE.md §4.4 "Food database").
 *
 * Two kinds of food can be logged by hand:
 *   - catalogue foods: FITO's bundled list built from USDA FoodData Central (see
 *     nutrition/food-catalogue.ts). Shipped with the app and the API, so search is instant and
 *     offline, and the server checks every id against the same list.
 *   - custom foods: foods a user creates from a label, stored per user. Only their owner can read,
 *     change, delete or log them.
 *
 * A log request names a food and a portion (grams, or a number of one of the food's servings). The
 * server looks the food up, works out the grams and computes the nutrients itself. It never
 * accepts calorie or macro totals from the client.
 */
import { z } from 'zod';

import { FOOD_LIMITS, foodNameSchema, mealSchema, nutrientsSchema } from './food';
import type { Nutrients } from '../nutrition/food';

export const FOOD_CATEGORIES = [
  'indian_meals',
  'rice_grains',
  'breads',
  'dal_legumes',
  'fruits',
  'vegetables',
  'dairy',
  'eggs_nonveg',
  'snacks',
  'nuts_seeds',
  'sweets',
  'beverages',
  'fats_oils',
  'protein',
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

/** Catalogue categories plus "custom" for the user's own foods. */
export const foodCategorySchema = z.enum([...FOOD_CATEGORIES, 'custom']);
export type FoodCategoryOrCustom = z.infer<typeof foodCategorySchema>;

export const FOOD_CATEGORY_LABELS: Record<FoodCategoryOrCustom, string> = {
  indian_meals: 'Indian dishes',
  rice_grains: 'Rice & grains',
  breads: 'Roti & breads',
  dal_legumes: 'Dal & legumes',
  fruits: 'Fruits',
  vegetables: 'Vegetables',
  dairy: 'Dairy',
  eggs_nonveg: 'Eggs & non-veg',
  snacks: 'Snacks',
  nuts_seeds: 'Nuts & seeds',
  sweets: 'Sweets',
  beverages: 'Drinks',
  fats_oils: 'Oils & fats',
  protein: 'Protein',
  custom: 'My foods',
};

export const FOOD_DB_LIMITS = {
  /** Custom foods one user can keep. */
  customFoodsMax: 300,
  /** Extra servings on a custom food (grams are always available). */
  customServingsMax: 4,
  servingLabelMax: 30,
  brandMax: 60,
  favouritesMax: 200,
  /** Servings can be logged in quarter steps, up to this many. */
  servingAmountMin: 0.25,
  servingAmountMax: 20,
  /** Recently logged and frequent foods returned by GET /foods/recents. */
  recentsMax: 20,
  frequentMax: 8,
  /** How far back "frequent" looks. */
  frequentDays: 30,
} as const;

const catalogueIdSchema = z
  .string()
  .max(40)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Unknown food.');
const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/, 'Unknown food.');

/** Which food: a catalogue slug, or the id of one of the user's custom foods. */
export const foodRefSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('catalog'), id: catalogueIdSchema }),
  z.object({ source: z.literal('custom'), id: objectIdSchema }),
]);
export type FoodRef = z.infer<typeof foodRefSchema>;

export function foodRefKey(ref: FoodRef): string {
  return `${ref.source}:${ref.id}`;
}

export function sameFoodRef(a: FoodRef | null | undefined, b: FoodRef | null | undefined): boolean {
  return !!a && !!b && a.source === b.source && a.id === b.id;
}

/** A named portion of a food, e.g. "1 roti" = 43 g. */
export const foodServingSchema = z.object({
  id: z.string().max(24),
  label: z.string(),
  grams: z.number().positive(),
});
export type FoodServing = z.infer<typeof foodServingSchema>;

/**
 * How much was eaten: grams, or a number of one of the food's servings.
 * `unit` is "g" or a serving id from the food.
 */
export const portionSchema = z
  .object({
    unit: z.string().min(1).max(24),
    amount: z.number().positive(),
  })
  .superRefine((p, ctx) => {
    if (p.unit === 'g') {
      if (
        !Number.isInteger(p.amount) ||
        p.amount < FOOD_LIMITS.gramsMin ||
        p.amount > FOOD_LIMITS.gramsMax
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['amount'],
          message: `Enter whole grams from ${FOOD_LIMITS.gramsMin} to ${FOOD_LIMITS.gramsMax}.`,
        });
      }
      return;
    }
    if (
      p.amount < FOOD_DB_LIMITS.servingAmountMin ||
      p.amount > FOOD_DB_LIMITS.servingAmountMax ||
      !Number.isInteger(p.amount * 4)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: `Use quarter steps from ${FOOD_DB_LIMITS.servingAmountMin} to ${FOOD_DB_LIMITS.servingAmountMax}.`,
      });
    }
  });
export type Portion = z.infer<typeof portionSchema>;

/** One food as the app shows it, from the catalogue or the user's own list. */
export const foodViewSchema = z.object({
  ref: foodRefSchema,
  name: z.string(),
  category: foodCategorySchema,
  brand: z.string().nullable(),
  per100g: nutrientsSchema,
  /** False when the source has no fibre value; fibre is then shown as unknown, not as zero. */
  fiberReported: z.boolean(),
  servings: z.array(foodServingSchema),
  /** Set when the values are a typical recipe rather than an analysis, with why. */
  approximate: z.string().nullable(),
  /** Where the values come from, e.g. "USDA SR Legacy (2018) #174075" or "Your food". */
  sourceLabel: z.string(),
  aliases: z.array(z.string()),
});
export type FoodView = z.infer<typeof foodViewSchema>;

// Custom foods

/**
 * Nutrition per 100 g as typed from a label. Each value has a hard range, and together they must
 * be physically possible: macros cannot weigh more than the food, and the calories must roughly
 * agree with the macros (4 kcal/g protein and carbs, 9 kcal/g fat).
 */
export const per100gInputSchema = z
  .object({
    kcal: z.number().min(0).max(900),
    proteinG: z.number().min(0).max(100),
    carbsG: z.number().min(0).max(100),
    fatG: z.number().min(0).max(100),
    fiberG: z.number().min(0).max(100),
  })
  .superRefine((n, ctx) => {
    for (const issue of per100gProblems(n)) ctx.addIssue({ code: 'custom', ...issue });
  });

/** The cross-field checks behind `per100gInputSchema`, also run on the server before saving. */
export function per100gProblems(n: Nutrients): { path: string[]; message: string }[] {
  const problems: { path: string[]; message: string }[] = [];
  if (n.proteinG + n.carbsG + n.fatG > 100.5) {
    problems.push({
      path: ['carbsG'],
      message: 'Protein, carbs and fat add up to more than 100 g. Check the label.',
    });
  }
  // Fibre is not compared with carbs: some labels count it inside carbohydrate, others apart.
  const estimate = 4 * n.proteinG + 4 * n.carbsG + 9 * n.fatG;
  if (n.kcal < estimate * 0.7 - 20 || n.kcal > estimate * 1.3 + 30) {
    problems.push({
      path: ['kcal'],
      message: `Calories do not match the macros (about ${Math.round(estimate)} kcal expected). Check the label.`,
    });
  }
  return problems;
}

export const customServingInputSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Name this serving, e.g. "1 bowl".')
    .max(FOOD_DB_LIMITS.servingLabelMax),
  grams: z
    .number()
    .min(1, 'At least 1 g.')
    .max(FOOD_LIMITS.gramsMax, `At most ${FOOD_LIMITS.gramsMax} g.`),
});

/** POST /foods/custom and PUT /foods/custom/:id: the whole food. */
export const customFoodRequestSchema = z.object({
  name: foodNameSchema,
  brand: z.string().trim().max(FOOD_DB_LIMITS.brandMax).nullish(),
  per100g: per100gInputSchema,
  servings: z.array(customServingInputSchema).max(FOOD_DB_LIMITS.customServingsMax).default([]),
});
export type CustomFoodRequest = z.input<typeof customFoodRequestSchema>;

export const customFoodSchema = z.object({
  id: z.string(),
  name: z.string(),
  brand: z.string().nullable(),
  per100g: nutrientsSchema,
  servings: z.array(foodServingSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CustomFood = z.infer<typeof customFoodSchema>;

export const customFoodListSchema = z.object({ items: z.array(customFoodSchema) });
export type CustomFoodList = z.infer<typeof customFoodListSchema>;

/** A custom food in the shape the app searches and shows. */
export function customFoodView(food: CustomFood): FoodView {
  return {
    ref: { source: 'custom', id: food.id },
    name: food.name,
    category: 'custom',
    brand: food.brand,
    per100g: food.per100g,
    fiberReported: true,
    servings: food.servings,
    approximate: null,
    sourceLabel: 'Your food',
    aliases: food.brand ? [food.brand] : [],
  };
}

// Favourites and recents

export const favouriteListSchema = z.object({ items: z.array(foodViewSchema) });
export type FavouriteList = z.infer<typeof favouriteListSchema>;

/** PUT|DELETE /foods/favourites/:source/:id */
export const favouriteParamsSchema = z
  .object({ source: z.enum(['catalog', 'custom']), id: z.string().max(40) })
  .transform((p, ctx) => {
    const parsed = foodRefSchema.safeParse(p);
    if (!parsed.success) {
      ctx.addIssue({ code: 'custom', message: 'Unknown food.' });
      return z.NEVER;
    }
    return parsed.data;
  });

export const recentFoodSchema = z.object({
  food: foodViewSchema,
  /** The portion used last time, to log it again in one tap. */
  lastPortion: z.object({ unit: z.string(), amount: z.number() }),
  lastMeal: mealSchema,
  lastLoggedAt: z.iso.datetime(),
  /** Times logged in the last `frequentDays`. */
  count: z.number().int().nonnegative(),
});
export type RecentFood = z.infer<typeof recentFoodSchema>;

/** GET /foods/recents: the newest distinct foods, and the most often logged ones. */
export const recentFoodsSchema = z.object({
  recent: z.array(recentFoodSchema),
  frequent: z.array(recentFoodSchema),
});
export type RecentFoods = z.infer<typeof recentFoodsSchema>;

// Logging

export const logFoodItemSchema = z.object({ food: foodRefSchema, portion: portionSchema });
export type LogFoodItem = z.infer<typeof logFoodItemSchema>;

/**
 * POST /food-logs/entries: add one or more foods to a meal. The same food may appear more than
 * once; each item becomes its own entry. No nutrient values are accepted.
 */
export const addFoodEntriesRequestSchema = z.object({
  localDate: z.iso.date(),
  meal: mealSchema,
  items: z
    .array(logFoodItemSchema)
    .min(1, 'Add at least one food.')
    .max(FOOD_LIMITS.itemsMax, `Add up to ${FOOD_LIMITS.itemsMax} foods at a time.`),
});
export type AddFoodEntriesRequest = z.infer<typeof addFoodEntriesRequestSchema>;

/**
 * PATCH /food-logs/entries/:id: change how much, or move it to another meal of the same day.
 * Entries from the AI scanner have no servings, so only grams apply to them.
 */
export const updateFoodEntryRequestSchema = z
  .object({ portion: portionSchema.optional(), meal: mealSchema.optional() })
  .refine((v) => v.portion !== undefined || v.meal !== undefined, 'Nothing to change.');
export type UpdateFoodEntryRequest = z.infer<typeof updateFoodEntryRequestSchema>;
