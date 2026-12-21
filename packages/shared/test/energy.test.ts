import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
  calculateBmr,
  calculateNutritionTargets,
  calculateTdee,
  kcalFromMacros,
  MIN_DAILY_KCAL,
} from '../src';

describe('calculateBmr (Mifflin–St Jeor)', () => {
  it('matches the published equation for a male', () => {
    // 10*80 + 6.25*180 - 5*28 + 5 = 1790
    expect(calculateBmr({ weightKg: 80, heightCm: 180, ageYears: 28, sex: 'male' })).toBe(1790);
  });

  it('matches the published equation for a female', () => {
    // 10*60 + 6.25*165 - 5*30 - 161 = 1320.25
    expect(calculateBmr({ weightKg: 60, heightCm: 165, ageYears: 30, sex: 'female' })).toBe(
      1320.25,
    );
  });

  it('uses the midpoint constant when sex is not specified', () => {
    // 10*70 + 6.25*175 - 5*35 - 78 = 1540.75
    expect(calculateBmr({ weightKg: 70, heightCm: 175, ageYears: 35 })).toBe(1540.75);
  });
});

describe('calculateTdee', () => {
  it('applies the activity multiplier', () => {
    expect(calculateTdee(1790, 'moderate')).toBeCloseTo(2774.5, 5);
    expect(calculateTdee(1000, 'very_active')).toBeCloseTo(1900, 5);
  });
});

describe('calculateNutritionTargets', () => {
  it('produces a surplus with goal-based protein for muscle gain', () => {
    const t = calculateNutritionTargets({
      weightKg: 80,
      heightCm: 180,
      ageYears: 28,
      sex: 'male',
      activityLevel: 'moderate',
      goal: 'build_muscle',
    });
    expect(t).toEqual({
      bmr: 1790,
      tdee: 2775,
      kcal: 3050, // 2774.5 * 1.10 = 3051.95 → nearest 10
      proteinG: 160, // 2.0 g/kg
      fatG: 85, // 25 % of kcal / 9
      carbsG: 411, // remainder
      flooredToMinimum: false,
    });
  });

  it('keeps macros consistent with the calorie target (within rounding)', () => {
    const t = calculateNutritionTargets({
      weightKg: 60,
      heightCm: 165,
      ageYears: 30,
      sex: 'female',
      activityLevel: 'sedentary',
      goal: 'lose_fat',
    });
    expect(t.kcal).toBe(1270);
    expect(Math.abs(kcalFromMacros(t) - t.kcal)).toBeLessThanOrEqual(6);
  });

  it('never goes below the safety floor', () => {
    const t = calculateNutritionTargets({
      weightKg: 45,
      heightCm: 150,
      ageYears: 60,
      sex: 'female',
      activityLevel: 'sedentary',
      goal: 'lose_fat',
    });
    expect(t.kcal).toBe(MIN_DAILY_KCAL.female);
    expect(t.flooredToMinimum).toBe(true);
    expect(t.carbsG).toBeGreaterThanOrEqual(0);
  });

  it('rejects implausible or under-age profiles', () => {
    const base = {
      weightKg: 70,
      heightCm: 175,
      ageYears: 30,
      activityLevel: 'light',
      goal: 'maintain',
    } as const;
    expect(() => calculateNutritionTargets({ ...base, ageYears: 15 })).toThrow(ZodError);
    expect(() => calculateNutritionTargets({ ...base, weightKg: 10 })).toThrow(ZodError);
    expect(() => calculateNutritionTargets({ ...base, heightCm: 300 })).toThrow(ZodError);
  });
});
