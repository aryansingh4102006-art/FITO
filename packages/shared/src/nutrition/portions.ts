/**
 * Serving conversions: from "2 roti" or "150 g" to grams and nutrients. The app uses these to
 * show live totals while the user picks a quantity; the API uses the same functions to compute
 * what it saves, so the two always agree.
 */
import { FOOD_LIMITS } from '../schemas/food';
import type { FoodServing, Portion } from '../schemas/food-database';
import { scaleNutrients, type Nutrients } from './food';

export type ResolvedPortion =
  | { ok: true; grams: number; label: string }
  | { ok: false; reason: 'unknown_serving' | 'too_small' | 'too_large' };

function amountText(amount: number): string {
  // Quarter steps read as fractions: 0.5 -> "½", 1.25 -> "1¼".
  const whole = Math.floor(amount);
  const frac = Math.round((amount - whole) * 4);
  const fracText = ['', '¼', '½', '¾'][frac] ?? '';
  if (whole === 0 && fracText) return fracText;
  return `${whole}${fracText}`;
}

/** "2 roti", "½ cup", "3 × 10 grapes", "150 g". */
export function portionLabel(servings: readonly FoodServing[], portion: Portion): string {
  if (portion.unit === 'g') return `${portion.amount} g`;
  const serving = servings.find((s) => s.id === portion.unit);
  if (!serving) return `${amountText(portion.amount)} serving`;
  if (portion.amount === 1) return serving.label;
  if (serving.label.startsWith('1 '))
    return `${amountText(portion.amount)} ${serving.label.slice(2)}`;
  return `${amountText(portion.amount)} × ${serving.label}`;
}

/** Grams for a portion, rounded to 0.1 g, within the diary's limits. */
export function resolvePortion(
  servings: readonly FoodServing[],
  portion: Portion,
): ResolvedPortion {
  let grams: number;
  if (portion.unit === 'g') grams = portion.amount;
  else {
    const serving = servings.find((s) => s.id === portion.unit);
    if (!serving) return { ok: false, reason: 'unknown_serving' };
    grams = serving.grams * portion.amount;
  }
  grams = Math.round(grams * 10) / 10;
  if (grams < FOOD_LIMITS.gramsMin) return { ok: false, reason: 'too_small' };
  if (grams > FOOD_LIMITS.gramsMax) return { ok: false, reason: 'too_large' };
  return { ok: true, grams, label: portionLabel(servings, portion) };
}

/** Nutrients for a portion of a food, or null when the portion is not valid for it. */
export function portionNutrients(
  food: { per100g: Nutrients; servings: readonly FoodServing[] },
  portion: Portion,
): { grams: number; label: string; nutrients: Nutrients } | null {
  const resolved = resolvePortion(food.servings, portion);
  if (!resolved.ok) return null;
  return {
    grams: resolved.grams,
    label: resolved.label,
    nutrients: scaleNutrients(food.per100g, resolved.grams),
  };
}

/** The portion a food opens with: its first serving, or 100 g. */
export function defaultPortion(food: { servings: readonly FoodServing[] }): Portion {
  const first = food.servings[0];
  return first ? { unit: first.id, amount: 1 } : { unit: 'g', amount: 100 };
}

export const PORTION_REASON_MESSAGES: Record<
  Exclude<ResolvedPortion, { ok: true }>['reason'],
  string
> = {
  unknown_serving: 'That serving is not available for this food.',
  too_small: `That is less than ${FOOD_LIMITS.gramsMin} g.`,
  too_large: `That is more than ${FOOD_LIMITS.gramsMax} g. Split it into separate entries.`,
};
