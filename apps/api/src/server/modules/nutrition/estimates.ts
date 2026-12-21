/**
 * Turns a validated model answer into scan items the app can trust to be sane: bounded grams,
 * physically possible per-100 g values, and energy that agrees with the macros. A model can be
 * confidently wrong; these rules stop impossible numbers from reaching a user's diary.
 */
import { FOOD_LIMITS, kcalFromFoodMacros, roundNutrients, type Nutrients } from '@fito/shared';
import type { FoodScanDoc } from '@/server/db/collections';
import type { ModelFoodScan } from '@/server/ai/prompts/food-scan';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const tidy = (text: string | null | undefined, max: number) => {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : undefined;
};

/** Per-100 g values that can exist in real food. */
export function plausiblePer100g(raw: Nutrients): { per100g: Nutrients; adjusted: boolean } {
  let adjusted = false;
  let proteinG = clamp(raw.proteinG, 0, 100);
  let carbsG = clamp(raw.carbsG, 0, 100);
  let fatG = clamp(raw.fatG, 0, 100);
  let fiberG = clamp(raw.fiberG, 0, 50);
  fiberG = Math.min(fiberG, carbsG); // fibre is part of total carbohydrate

  // The macros of 100 g cannot weigh more than 100 g.
  const mass = proteinG + carbsG + fatG;
  if (mass > 100) {
    const f = 100 / mass;
    proteinG *= f;
    carbsG *= f;
    fatG *= f;
    fiberG = Math.min(fiberG, carbsG);
    adjusted = true;
  }

  // Energy must agree with the macros; when the model's kcal is off, trust the macros.
  const implied = kcalFromFoodMacros({ proteinG, carbsG, fatG, fiberG });
  let kcal = clamp(raw.kcal, 0, 900);
  if (Math.abs(kcal - implied) > Math.max(25, implied * 0.2)) {
    kcal = implied;
    adjusted = true;
  }
  return { per100g: roundNutrients({ kcal, proteinG, carbsG, fatG, fiberG }), adjusted };
}

export function itemsFromModel(answer: ModelFoodScan): FoodScanDoc['items'] {
  if (!answer.foodDetected) return [];
  return answer.items.slice(0, FOOD_LIMITS.itemsMax).map((item) => {
    const { per100g, adjusted } = plausiblePer100g(item.per100g);
    // Rewritten numbers are less certain than the model claimed.
    const confidence = clamp(item.confidence, 0, 1) * (adjusted ? 0.85 : 1);
    const uncertainty = tidy(item.uncertainty, 160);
    return {
      name: tidy(item.name, FOOD_LIMITS.nameMax) ?? 'Food',
      portion: tidy(item.portion, 60) ?? `${Math.round(item.grams)} g`,
      grams: Math.round(clamp(item.grams, FOOD_LIMITS.gramsMin, FOOD_LIMITS.gramsMax)),
      per100g,
      confidence: Math.round(confidence * 100) / 100,
      ...(uncertainty ? { uncertainty } : {}),
    };
  });
}

export function notesFromModel(answer: ModelFoodScan): string | undefined {
  return tidy(answer.notes, 200);
}
