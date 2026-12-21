import {
  energyProfileSchema,
  type ActivityLevel,
  type EnergyProfile,
  type FitnessGoal,
  type Sex,
} from '../schemas/profile';
import { roundTo } from '../units';

/** Mifflin–St Jeor sex constants (kcal/day). */
const SEX_CONSTANT: Record<Sex, number> = { male: 5, female: -161 };
/** Used when the user prefers not to state sex: the midpoint of the two constants. */
const UNSPECIFIED_SEX_CONSTANT = (SEX_CONSTANT.male + SEX_CONSTANT.female) / 2;

export const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

/** Calorie adjustment relative to maintenance (TDEE), per goal. */
export const GOAL_ENERGY_ADJUSTMENT: Record<FitnessGoal, number> = {
  lose_fat: -0.2,
  recomp: -0.05,
  maintain: 0,
  strength: 0.05,
  build_muscle: 0.1,
};

/** Daily protein in grams per kg of body weight, per goal. */
export const PROTEIN_G_PER_KG: Record<FitnessGoal, number> = {
  lose_fat: 2.2,
  recomp: 2.2,
  maintain: 1.8,
  strength: 2.0,
  build_muscle: 2.0,
};

/** Share of calories from fat, with an absolute minimum in g/kg. */
export const FAT_ENERGY_SHARE = 0.25;
export const MIN_FAT_G_PER_KG = 0.6;

/** Safety floors: FITO never recommends a daily target below these values. */
export const MIN_DAILY_KCAL: Record<Sex | 'unspecified', number> = {
  male: 1500,
  female: 1200,
  unspecified: 1350,
};

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

export interface NutritionTargets {
  bmr: number;
  tdee: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** True when the safety floor raised the goal-adjusted target. */
  flooredToMinimum: boolean;
}

/** Basal metabolic rate (kcal/day), Mifflin–St Jeor equation. */
export function calculateBmr(
  input: Pick<EnergyProfile, 'weightKg' | 'heightCm' | 'ageYears' | 'sex'>,
): number {
  const sexConstant = input.sex ? SEX_CONSTANT[input.sex] : UNSPECIFIED_SEX_CONSTANT;
  return 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.ageYears + sexConstant;
}

/** Total daily energy expenditure (kcal/day). */
export function calculateTdee(bmr: number, activityLevel: ActivityLevel): number {
  return bmr * ACTIVITY_MULTIPLIER[activityLevel];
}

/**
 * Deterministic daily calorie and macro targets.
 * Throws a ZodError if the profile is outside plausible ranges.
 */
export function calculateNutritionTargets(profile: EnergyProfile): NutritionTargets {
  const p = energyProfileSchema.parse(profile);

  const bmr = calculateBmr(p);
  const tdee = calculateTdee(bmr, p.activityLevel);
  const adjusted = tdee * (1 + GOAL_ENERGY_ADJUSTMENT[p.goal]);
  const floor = MIN_DAILY_KCAL[p.sex ?? 'unspecified'];
  const flooredToMinimum = adjusted < floor;
  const kcal = Math.round(Math.max(adjusted, floor) / 10) * 10;

  const proteinG = Math.round(PROTEIN_G_PER_KG[p.goal] * p.weightKg);
  const fatG = Math.round(
    Math.max((kcal * FAT_ENERGY_SHARE) / KCAL_PER_G.fat, MIN_FAT_G_PER_KG * p.weightKg),
  );
  const remainingKcal = kcal - proteinG * KCAL_PER_G.protein - fatG * KCAL_PER_G.fat;
  const carbsG = Math.max(0, Math.round(remainingKcal / KCAL_PER_G.carbs));

  return {
    bmr: roundTo(bmr),
    tdee: roundTo(tdee),
    kcal,
    proteinG,
    carbsG,
    fatG,
    flooredToMinimum,
  };
}

/** Energy (kcal) implied by a macro split. */
export function kcalFromMacros(macros: { proteinG: number; carbsG: number; fatG: number }): number {
  return (
    macros.proteinG * KCAL_PER_G.protein +
    macros.carbsG * KCAL_PER_G.carbs +
    macros.fatG * KCAL_PER_G.fat
  );
}
