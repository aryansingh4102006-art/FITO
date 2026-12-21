/**
 * FITO's bundled food catalogue (DATABASE_SCHEMA.md "Food catalogue").
 *
 * The values live in food-catalogue.data.ts, generated from USDA FoodData Central by
 * scripts/build-food-catalogue.mjs; every food carries its USDA record id. Like the exercise
 * library this is code, not a collection: the app searches it offline and the API checks every
 * catalogue id against the same list. Ids are stable: never rename or reuse one, because diary
 * entries and favourites refer to them.
 */
import type { FoodCategory, FoodView } from '../schemas/food-database';
import { CATALOGUE_FOODS } from './food-catalogue.data';
import type { Nutrients } from './food';

export interface CatalogueServing {
  id: string;
  label: string;
  grams: number;
  /** The USDA portion the weight was taken from. */
  usdaPortion: string;
}

export interface CatalogueFood {
  id: string;
  name: string;
  category: FoodCategory;
  aliases: string[];
  per100g: Nutrients;
  fiberReported: boolean;
  servings: CatalogueServing[];
  source: { dataset: string; fdcId: number; description: string };
  /** Present when the values are a typical recipe, with the reason. */
  approximate?: string;
}

export { CATALOGUE_FOODS };

const BY_ID = new Map(CATALOGUE_FOODS.map((f) => [f.id, f]));

export function findCatalogueFood(id: string): CatalogueFood | undefined {
  return BY_ID.get(id);
}

export function catalogueFoodView(food: CatalogueFood): FoodView {
  return {
    ref: { source: 'catalog', id: food.id },
    name: food.name,
    category: food.category,
    brand: null,
    per100g: food.per100g,
    fiberReported: food.fiberReported,
    servings: food.servings.map(({ id, label, grams }) => ({ id, label, grams })),
    approximate: food.approximate ?? null,
    sourceLabel: `${food.source.dataset} #${food.source.fdcId}`,
    aliases: food.aliases,
  };
}

let views: readonly FoodView[] | undefined;
/** The whole catalogue in the app's food shape, built once. */
export function catalogueFoodViews(): readonly FoodView[] {
  views ??= CATALOGUE_FOODS.map(catalogueFoodView);
  return views;
}

/** Shown before the user types: common foods to start from. */
export const SUGGESTED_SEARCHES = [
  'roti',
  'dal',
  'rice',
  'egg',
  'paneer',
  'curd',
  'chicken',
  'banana',
  'oats',
  'milk',
] as const;
