/**
 * Nutrient arithmetic shared by the API and the app, so a portion edited on the phone shows exactly
 * the numbers the server will save. Values are per portion; `per100g` is per 100 g as served.
 */

export interface Nutrients {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

export const ZERO_NUTRIENTS: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** Whole kcal, grams to one decimal. */
export function roundNutrients(n: Nutrients): Nutrients {
  return {
    kcal: Math.round(n.kcal),
    proteinG: oneDecimal(n.proteinG),
    carbsG: oneDecimal(n.carbsG),
    fatG: oneDecimal(n.fatG),
    fiberG: oneDecimal(n.fiberG),
  };
}

/** The nutrients in `grams` of a food with the given per-100 g values. */
export function scaleNutrients(per100g: Nutrients, grams: number): Nutrients {
  const f = Math.max(0, grams) / 100;
  return roundNutrients({
    kcal: per100g.kcal * f,
    proteinG: per100g.proteinG * f,
    carbsG: per100g.carbsG * f,
    fatG: per100g.fatG * f,
    fiberG: per100g.fiberG * f,
  });
}

/** Sum of several portions, rounded once at the end. */
export function sumNutrients(list: readonly Nutrients[]): Nutrients {
  return roundNutrients(
    list.reduce<Nutrients>(
      (acc, n) => ({
        kcal: acc.kcal + n.kcal,
        proteinG: acc.proteinG + n.proteinG,
        carbsG: acc.carbsG + n.carbsG,
        fatG: acc.fatG + n.fatG,
        fiberG: acc.fiberG + n.fiberG,
      }),
      ZERO_NUTRIENTS,
    ),
  );
}

/** Energy of a food implied by its macros (Atwater: 4/4/9 kcal per g, fibre about 2 kcal per g). */
export function kcalFromFoodMacros(n: Omit<Nutrients, 'kcal'>): number {
  return 4 * n.proteinG + 4 * Math.max(0, n.carbsG - n.fiberG) + 9 * n.fatG + 2 * n.fiberG;
}
