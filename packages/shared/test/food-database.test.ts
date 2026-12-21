import { describe, expect, it } from 'vitest';

import {
  CATALOGUE_FOODS,
  FOOD_CATEGORIES,
  SUGGESTED_SEARCHES,
  addFoodEntriesRequestSchema,
  catalogueFoodViews,
  createFoodIndex,
  customFoodRequestSchema,
  customFoodView,
  defaultPortion,
  favouriteParamsSchema,
  findCatalogueFood,
  foodRefSchema,
  normalizeFoodText,
  per100gProblems,
  phoneticKey,
  portionLabel,
  portionNutrients,
  portionSchema,
  resolvePortion,
  updateFoodEntryRequestSchema,
} from '../src';

const index = createFoodIndex(catalogueFoodViews());
const top = (q: string, category?: (typeof FOOD_CATEGORIES)[number]) =>
  index.search(q, { category, limit: 5 }).map((f) => f.ref.id);

describe('food catalogue', () => {
  it('has unique slug ids, known categories and a USDA record for every food', () => {
    const ids = CATALOGUE_FOODS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(CATALOGUE_FOODS.length).toBeGreaterThan(140);
    for (const food of CATALOGUE_FOODS) {
      expect(food.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(FOOD_CATEGORIES).toContain(food.category);
      expect(food.source.fdcId).toBeGreaterThan(0);
      expect(food.source.dataset).toMatch(/^USDA /);
      expect(food.source.description.length).toBeGreaterThan(0);
      expect(food.servings.length).toBeGreaterThan(0);
      for (const s of food.servings) {
        expect(s.grams).toBeGreaterThan(0);
        expect(s.usdaPortion.length).toBeGreaterThan(0);
      }
    }
  });

  it('covers every category the brief asks for', () => {
    for (const category of FOOD_CATEGORIES) {
      expect(CATALOGUE_FOODS.some((f) => f.category === category)).toBe(true);
    }
  });

  it('passes the same plausibility check as custom foods', () => {
    for (const food of CATALOGUE_FOODS) expect(per100gProblems(food.per100g), food.id).toEqual([]);
  });

  it('flags mixed Indian dishes as approximate, with a reason', () => {
    for (const food of CATALOGUE_FOODS.filter((f) => f.category === 'indian_meals')) {
      expect(food.approximate, food.id).toMatch(/\w/);
    }
    expect(findCatalogueFood('paneer')?.approximate).toMatch(/label/);
    expect(findCatalogueFood('rice-white')?.approximate).toBeUndefined();
  });

  it('keeps USDA values as published (traceability spot checks)', () => {
    const roti = findCatalogueFood('roti');
    expect(roti?.source.fdcId).toBe(174075);
    expect(roti?.per100g).toEqual({
      kcal: 299,
      proteinG: 7.85,
      carbsG: 46.13,
      fatG: 9.2,
      fiberG: 9.7,
    });
    expect(roti?.servings[0]).toMatchObject({ label: '1 roti', grams: 43 });
    expect(findCatalogueFood('egg-boiled')?.servings[0]?.grams).toBe(50);
    expect(findCatalogueFood('whey')?.servings[0]?.grams).toBeCloseTo(28.7, 1);
  });

  it('marks foods whose source has no fibre value', () => {
    expect(findCatalogueFood('makhana')?.fiberReported).toBe(false);
    expect(findCatalogueFood('dal')?.fiberReported).toBe(true);
  });

  it('has suggested searches that all find something', () => {
    for (const q of SUGGESTED_SEARCHES) expect(top(q).length, q).toBeGreaterThan(0);
  });
});

describe('food search', () => {
  it('folds common romanisation variants', () => {
    expect(phoneticKey('chapathi')).toBe(phoneticKey('chapati'));
    expect(phoneticKey('daal')).toBe(phoneticKey('dal'));
    expect(phoneticKey('idly')).toBe(phoneticKey('idli'));
    expect(phoneticKey('poori')).toBe(phoneticKey('puri'));
    expect(normalizeFoodText('  Pão  de-Queijo! ')).toBe('pao de queijo');
  });

  it('finds foods by English, Hindi and alternative spellings', () => {
    expect(top('chapathi')[0]).toBe('roti');
    expect(top('daal')[0]).toBe('dal');
    expect(top('idly')[0]).toBe('idli');
    expect(top('dahi')[0]).toBe('curd');
    expect(top('aloo')[0]).toBe('potato');
    expect(top('shimla mirch')[0]).toBe('capsicum');
    expect(top('bhindi')[0]).toBe('okra');
    expect(top('kela')[0]).toBe('banana');
    expect(top('chawal')[0]).toBe('rice-white');
    expect(top('biriyani')).toEqual(
      expect.arrayContaining(['chicken-biryani', 'mutton-biryani', 'veg-biryani']),
    );
  });

  it('ranks the plain food before dishes that contain it', () => {
    expect(top('rice')[0]).toBe('rice-white');
    expect(top('roti')[0]).toBe('roti');
    expect(top('chicken')[0]).toBe('chicken-breast');
  });

  it('tolerates plurals, prefixes and one typo', () => {
    expect(top('eggs')[0]).toBe('egg-boiled');
    expect(top('chapa')[0]).toBe('roti');
    expect(top('protien')).toContain('whey');
    expect(top('banan')[0]).toBe('banana');
    expect(top('xyzzy')).toEqual([]);
  });

  it('requires every word to match, and filters by category', () => {
    expect(top('moong dal')[0]).toBe('moong');
    expect(top('milk', 'beverages')).toEqual(expect.arrayContaining(['soy-milk', 'almond-milk']));
    expect(top('milk', 'beverages')).not.toContain('milk-whole');
    expect(top('', 'fats_oils')).toHaveLength(5);
  });

  it('searches custom foods by name and brand', () => {
    const mine = customFoodView({
      id: 'a'.repeat(24),
      name: 'Protein bar',
      brand: 'Acme',
      per100g: { kcal: 380, proteinG: 30, carbsG: 40, fatG: 10, fiberG: 5 },
      servings: [{ id: 's1', label: '1 bar', grams: 60 }],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    const idx = createFoodIndex([...catalogueFoodViews(), mine]);
    expect(idx.search('acme')[0]?.ref).toEqual({ source: 'custom', id: 'a'.repeat(24) });
    expect(idx.search('bar', { category: 'custom' })).toHaveLength(1);
  });

  it('suggests completions', () => {
    expect(index.suggest('dal', 20)).toEqual(expect.arrayContaining(['dal tadka', 'dal chawal']));
    expect(index.suggest('')).toEqual([]);
  });
});

describe('portions', () => {
  const roti = catalogueFoodViews().find((f) => f.ref.id === 'roti');
  if (!roti) throw new Error('missing roti');

  it('converts servings and grams to grams', () => {
    expect(resolvePortion(roti.servings, { unit: 'piece', amount: 2 })).toEqual({
      ok: true,
      grams: 86,
      label: '2 roti',
    });
    expect(resolvePortion(roti.servings, { unit: 'g', amount: 150 })).toMatchObject({ grams: 150 });
    expect(resolvePortion(roti.servings, { unit: 'piece', amount: 0.5 })).toMatchObject({
      grams: 21.5,
      label: '½ roti',
    });
  });

  it('recalculates nutrients from per-100 g values', () => {
    const two = portionNutrients(roti, { unit: 'piece', amount: 2 });
    expect(two?.nutrients).toEqual({
      kcal: 257,
      proteinG: 6.8,
      carbsG: 39.7,
      fatG: 7.9,
      fiberG: 8.3,
    });
    const g100 = portionNutrients(roti, { unit: 'g', amount: 100 });
    expect(g100?.nutrients.kcal).toBe(299);
  });

  it('rejects unknown servings and out-of-range totals', () => {
    expect(resolvePortion(roti.servings, { unit: 'cup', amount: 1 })).toEqual({
      ok: false,
      reason: 'unknown_serving',
    });
    const rice = catalogueFoodViews().find((f) => f.ref.id === 'rice-white');
    expect(rice && resolvePortion(rice.servings, { unit: 'cup', amount: 20 })).toEqual({
      ok: false,
      reason: 'too_large',
    });
    expect(portionNutrients(roti, { unit: 'nope', amount: 1 })).toBeNull();
  });

  it('labels portions readably', () => {
    const servings = [
      { id: 'ten', label: '10 grapes', grams: 49 },
      { id: 'cup', label: '1 cup', grams: 151 },
    ];
    expect(portionLabel(servings, { unit: 'ten', amount: 2 })).toBe('2 × 10 grapes');
    expect(portionLabel(servings, { unit: 'cup', amount: 1.75 })).toBe('1¾ cup');
    expect(portionLabel(servings, { unit: 'cup', amount: 1 })).toBe('1 cup');
    expect(portionLabel(servings, { unit: 'g', amount: 80 })).toBe('80 g');
    expect(defaultPortion({ servings })).toEqual({ unit: 'ten', amount: 1 });
    expect(defaultPortion({ servings: [] })).toEqual({ unit: 'g', amount: 100 });
  });
});

describe('food database schemas', () => {
  it('validates quantities', () => {
    expect(portionSchema.safeParse({ unit: 'g', amount: 150 }).success).toBe(true);
    expect(portionSchema.safeParse({ unit: 'g', amount: 0 }).success).toBe(false);
    expect(portionSchema.safeParse({ unit: 'g', amount: 2001 }).success).toBe(false);
    expect(portionSchema.safeParse({ unit: 'g', amount: 12.5 }).success).toBe(false);
    expect(portionSchema.safeParse({ unit: 'g', amount: -5 }).success).toBe(false);
    expect(portionSchema.safeParse({ unit: 'cup', amount: 1.5 }).success).toBe(true);
    expect(portionSchema.safeParse({ unit: 'cup', amount: 1.3 }).success).toBe(false);
    expect(portionSchema.safeParse({ unit: 'cup', amount: 21 }).success).toBe(false);
    expect(portionSchema.safeParse({ unit: 'cup', amount: Number.NaN }).success).toBe(false);
  });

  it('accepts only well-formed food references', () => {
    expect(foodRefSchema.safeParse({ source: 'catalog', id: 'roti' }).success).toBe(true);
    expect(foodRefSchema.safeParse({ source: 'custom', id: 'f'.repeat(24) }).success).toBe(true);
    expect(foodRefSchema.safeParse({ source: 'custom', id: 'roti' }).success).toBe(false);
    expect(foodRefSchema.safeParse({ source: 'catalog', id: '$where' }).success).toBe(false);
    expect(favouriteParamsSchema.safeParse({ source: 'custom', id: 'x' }).success).toBe(false);
  });

  it('never accepts nutrient totals in a log request', () => {
    const parsed = addFoodEntriesRequestSchema.parse({
      localDate: '2026-12-20',
      meal: 'lunch',
      items: [
        { food: { source: 'catalog', id: 'roti' }, portion: { unit: 'piece', amount: 2 }, kcal: 1 },
        { food: { source: 'catalog', id: 'roti' }, portion: { unit: 'piece', amount: 1 } },
      ],
    });
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).not.toHaveProperty('kcal');
    expect(
      addFoodEntriesRequestSchema.safeParse({ localDate: '2026-12-20', meal: 'lunch', items: [] })
        .success,
    ).toBe(false);
  });

  it('requires a change when editing an entry', () => {
    expect(updateFoodEntryRequestSchema.safeParse({}).success).toBe(false);
    expect(updateFoodEntryRequestSchema.safeParse({ meal: 'dinner' }).success).toBe(true);
  });

  it('checks custom food values are physically possible', () => {
    const base = {
      name: 'Protein bar',
      per100g: { kcal: 380, proteinG: 30, carbsG: 40, fatG: 10, fiberG: 5 },
    };
    expect(customFoodRequestSchema.safeParse(base).success).toBe(true);
    const tooMuch = { ...base, per100g: { ...base.per100g, proteinG: 60, carbsG: 50 } };
    expect(customFoodRequestSchema.safeParse(tooMuch).success).toBe(false);
    const wrongKcal = { ...base, per100g: { ...base.per100g, kcal: 50 } };
    expect(customFoodRequestSchema.safeParse(wrongKcal).success).toBe(false);
    expect(customFoodRequestSchema.safeParse({ ...base, name: '  ' }).success).toBe(false);
    const fiveServings = {
      ...base,
      servings: Array.from({ length: 5 }, () => ({ label: 'x', grams: 10 })),
    };
    expect(customFoodRequestSchema.safeParse(fiveServings).success).toBe(false);
    expect(
      customFoodRequestSchema.safeParse({ ...base, servings: [{ label: 'bar', grams: 0 }] })
        .success,
    ).toBe(false);
  });
});
