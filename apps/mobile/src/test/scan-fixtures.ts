import { scaleNutrients, type FoodScanResponse } from '@fito/shared';

/** A scan as the API returns it: two items with per-100 g values. */
const per100 = (kcal: number, p: number, c: number, f: number, fib: number) => ({
  kcal,
  proteinG: p,
  carbsG: c,
  fatG: f,
  fiberG: fib,
});

export const SCAN: FoodScanResponse = {
  id: 'f'.repeat(24),
  foodDetected: true,
  items: [
    {
      id: '0',
      name: 'Dal tadka',
      portion: '1 katori',
      grams: 150,
      per100g: per100(116, 6.8, 15.5, 3.2, 3.6),
      nutrients: scaleNutrients(per100(116, 6.8, 15.5, 3.2, 3.6), 150),
      confidence: 0.82,
      confidenceLevel: 'high',
      uncertainty: 'Ghee quantity is hard to see',
    },
    {
      id: '1',
      name: 'Jeera rice',
      portion: '1 cup',
      grams: 160,
      per100g: per100(150, 3, 28, 3, 0.6),
      nutrients: scaleNutrients(per100(150, 3, 28, 3, 0.6), 160),
      confidence: 0.6,
      confidenceLevel: 'medium',
      uncertainty: null,
    },
  ],
  totals: per100(414, 15, 68, 9.6, 6.4),
  overallConfidence: 'medium',
  notes: null,
  expiresAt: '2026-12-21T07:30:00.000Z',
};
