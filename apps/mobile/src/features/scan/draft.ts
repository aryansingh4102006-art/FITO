/**
 * The editable draft behind the scan result screen. The AI's estimate is a starting point: the
 * user can rename items, change grams and drop items. Numbers are recomputed with the same shared
 * arithmetic the server uses when it saves, so what the screen shows is what gets logged.
 */
import {
  confirmFoodScanRequestSchema,
  FOOD_LIMITS,
  foodGramsSchema,
  foodNameSchema,
  scaleNutrients,
  sumNutrients,
  type ConfidenceLevel,
  type ConfirmFoodScanRequest,
  type FoodScanResponse,
  type Meal,
  type Nutrients,
} from '@fito/shared';

export interface DraftItem {
  id: string;
  name: string;
  /** Text as typed, so a half-typed number is not overwritten. */
  gramsText: string;
  aiName: string;
  aiPortion: string;
  aiGrams: number;
  per100g: Nutrients;
  confidenceLevel: ConfidenceLevel;
  uncertainty: string | null;
  included: boolean;
}

export interface ScanDraft {
  scanId: string;
  items: DraftItem[];
}

export function draftFromScan(scan: FoodScanResponse): ScanDraft {
  return {
    scanId: scan.id,
    items: scan.items.map((item) => ({
      id: item.id,
      name: item.name,
      gramsText: String(item.grams),
      aiName: item.name,
      aiPortion: item.portion,
      aiGrams: item.grams,
      per100g: item.per100g,
      confidenceLevel: item.confidenceLevel,
      uncertainty: item.uncertainty,
      included: true,
    })),
  };
}

/** Whole grams from the text field, or null when it is not a usable number. */
export function parseGrams(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return null;
  const grams = Number(trimmed);
  return foodGramsSchema.safeParse(grams).success ? grams : null;
}

/** An item's nutrients at its current grams (zero while the grams are invalid). */
export function itemNutrients(item: DraftItem): Nutrients {
  const grams = parseGrams(item.gramsText);
  return scaleNutrients(item.per100g, grams ?? 0);
}

export function draftTotals(draft: ScanDraft): Nutrients {
  return sumNutrients(draft.items.filter((i) => i.included).map(itemNutrients));
}

export function updateItem(draft: ScanDraft, id: string, patch: Partial<DraftItem>): ScanDraft {
  return { ...draft, items: draft.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) };
}

/** Steps grams by `delta`, within the allowed range. */
export function stepGrams(item: DraftItem, delta: number): string {
  const current = parseGrams(item.gramsText) ?? item.aiGrams;
  const next = Math.min(FOOD_LIMITS.gramsMax, Math.max(FOOD_LIMITS.gramsMin, current + delta));
  return String(next);
}

export interface DraftErrors {
  /** Per item id. */
  items: Record<string, { name?: string; grams?: string }>;
  /** For the whole draft, e.g. every item removed. */
  form?: string;
}

export function validateDraft(draft: ScanDraft): DraftErrors {
  const errors: DraftErrors = { items: {} };
  const included = draft.items.filter((i) => i.included);
  if (included.length === 0) errors.form = 'Keep at least one item to save this meal.';
  for (const item of included) {
    const name = foodNameSchema.safeParse(item.name);
    const gramsOk = parseGrams(item.gramsText) !== null;
    if (!name.success || !gramsOk) {
      errors.items[item.id] = {
        ...(!name.success ? { name: name.error.issues[0]?.message ?? 'Check the name.' } : {}),
        ...(!gramsOk
          ? { grams: `Enter ${FOOD_LIMITS.gramsMin} to ${FOOD_LIMITS.gramsMax} g.` }
          : {}),
      };
    }
  }
  return errors;
}

export const hasErrors = (errors: DraftErrors) =>
  Boolean(errors.form) || Object.keys(errors.items).length > 0;

/** The confirm request for the included items. Validated with the shared contract. */
export function buildConfirmRequest(
  draft: ScanDraft,
  meal: Meal,
  localDate: string,
): ConfirmFoodScanRequest {
  return confirmFoodScanRequestSchema.parse({
    meal,
    localDate,
    items: draft.items
      .filter((i) => i.included)
      .map((i) => ({ itemId: i.id, name: i.name.trim(), grams: parseGrams(i.gramsText) })),
  });
}
