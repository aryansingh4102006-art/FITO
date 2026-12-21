/**
 * Onboarding answers while the user is still choosing (strings for typed numbers, display units),
 * per-step validation, and the conversion to the PATCH /me payload (metric, as stored).
 * Validation reuses the shared schemas, so the app accepts exactly what the API accepts.
 */
import {
  BODY_LIMITS,
  cmToFeetInches,
  displayNameSchema,
  feetInchesToCm,
  fitnessSectionSchema,
  kgToLb,
  lbToKg,
  LIMITATIONS_NOTE_MAX,
  roundTo,
  updateMeRequestSchema,
  type ActivityLevel,
  type Allergy,
  type DietPreference,
  type Equipment,
  type ExperienceLevel,
  type FitnessGoal,
  type InjuryArea,
  type Sex,
  type MeResponse,
  type UnitSystem,
  type UpdateMeRequest,
} from '@fito/shared';

export const STEPS = [
  'consent',
  'about',
  'body',
  'goal',
  'experience',
  'training',
  'limitations',
  'nutrition',
] as const;
export type Step = (typeof STEPS)[number];

export interface OnboardingDraft {
  healthConsent: boolean;
  displayName: string;
  age: string;
  /** undefined: not answered yet. null: prefer not to say. */
  sex: Sex | null | undefined;
  units: UnitSystem;
  heightCm: string;
  heightFt: string;
  heightIn: string;
  /** In the display unit: kg or lb. */
  weight: string;
  goal?: FitnessGoal;
  experience?: ExperienceLevel;
  activityLevel?: ActivityLevel;
  trainingDaysPerWeek?: number;
  sessionMinutes?: number;
  equipment: Equipment[];
  injuries: InjuryArea[];
  limitationsNote: string;
  diet?: DietPreference;
  allergies: Allergy[];
  mealsPerDay?: number;
}

export function initialDraft(units: UnitSystem = 'metric'): OnboardingDraft {
  return {
    healthConsent: false,
    displayName: '',
    age: '',
    sex: undefined,
    units,
    heightCm: '',
    heightFt: '',
    heightIn: '',
    weight: '',
    equipment: [],
    injuries: [],
    limitationsNote: '',
    allergies: [],
  };
}

export type StepErrors = Partial<Record<string, string>>;

/** Parses a typed number, accepting a decimal comma ("72,5"). NaN when not a plain number. */
export function parseNumber(text: string): number {
  const normalised = text.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(normalised) ? Number(normalised) : Number.NaN;
}

/** The typed height in centimetres (NaN if incomplete or not a number). */
export function heightInCm(draft: OnboardingDraft): number {
  if (draft.units === 'metric') return parseNumber(draft.heightCm);
  const feet = parseNumber(draft.heightFt);
  const inches = draft.heightIn.trim() === '' ? 0 : parseNumber(draft.heightIn);
  return Number.isNaN(feet) || Number.isNaN(inches) || inches >= 12
    ? Number.NaN
    : feetInchesToCm(feet, inches);
}

/** The typed weight in kilograms (NaN if not a number). */
export function weightInKg(draft: OnboardingDraft): number {
  const value = parseNumber(draft.weight);
  return draft.units === 'metric' ? value : lbToKg(value);
}

/** Switches units, converting anything already typed so no answer is lost. */
export function withUnits(draft: OnboardingDraft, units: UnitSystem): OnboardingDraft {
  if (units === draft.units) return draft;
  const cm = heightInCm(draft);
  const kg = weightInKg(draft);
  const next = { ...draft, units };
  if (units === 'imperial') {
    const { feet, inches } = Number.isNaN(cm) ? { feet: NaN, inches: NaN } : cmToFeetInches(cm);
    next.heightFt = Number.isNaN(feet) ? '' : String(feet);
    next.heightIn = Number.isNaN(inches) ? '' : String(inches);
    next.weight = Number.isNaN(kg) ? '' : String(roundTo(kgToLb(kg), 1));
  } else {
    next.heightCm = Number.isNaN(cm) ? '' : String(roundTo(cm));
    next.weight = Number.isNaN(kg) ? '' : String(roundTo(kg, 1));
  }
  return next;
}

/** Limits in the user's units, for messages they can act on. */
function heightRange(units: UnitSystem): string {
  const { min, max } = BODY_LIMITS.heightCm;
  if (units === 'metric') return `${min} and ${max} cm`;
  const lo = cmToFeetInches(min);
  const hi = cmToFeetInches(max);
  return `${lo.feet}′${lo.inches}″ and ${hi.feet}′${hi.inches}″`;
}

function weightRange(units: UnitSystem): string {
  const { min, max } = BODY_LIMITS.weightKg;
  return units === 'metric'
    ? `${min} and ${max} kg`
    : `${Math.ceil(kgToLb(min))} and ${Math.floor(kgToLb(max))} lb`;
}

const inRange = (value: number, { min, max }: { min: number; max: number }) =>
  !Number.isNaN(value) && value >= min && value <= max;

const CHOOSE_ONE = 'Choose one to continue.';

/** Errors for one step, keyed by field. Empty when the step can be completed. */
export function validateStep(step: Step, draft: OnboardingDraft): StepErrors {
  const errors: StepErrors = {};
  switch (step) {
    case 'consent':
      if (!draft.healthConsent) {
        errors.healthConsent = 'FITO needs your agreement to use these answers for your plan.';
      }
      break;
    case 'about': {
      const name = displayNameSchema.safeParse(draft.displayName);
      if (!name.success) errors.displayName = name.error.issues[0]?.message;
      const age = parseNumber(draft.age);
      const { min, max } = BODY_LIMITS.ageYears;
      if (draft.age.trim() === '') errors.age = 'Enter your age.';
      else if (!Number.isInteger(age)) errors.age = 'Enter your age in whole years.';
      else if (age < min) errors.age = `FITO is for people aged ${min} and over.`;
      else if (age > max) errors.age = `Enter an age between ${min} and ${max}.`;
      break;
    }
    case 'body':
      if (!inRange(heightInCm(draft), BODY_LIMITS.heightCm)) {
        errors.height = `Enter a height between ${heightRange(draft.units)}.`;
      }
      if (!inRange(weightInKg(draft), BODY_LIMITS.weightKg)) {
        errors.weight = `Enter a weight between ${weightRange(draft.units)}.`;
      }
      break;
    case 'goal':
      if (!draft.goal) errors.goal = CHOOSE_ONE;
      break;
    case 'experience':
      if (!draft.experience) errors.experience = CHOOSE_ONE;
      break;
    case 'training':
      if (!draft.activityLevel) errors.activityLevel = CHOOSE_ONE;
      if (!draft.trainingDaysPerWeek) errors.trainingDaysPerWeek = CHOOSE_ONE;
      if (!draft.sessionMinutes) errors.sessionMinutes = CHOOSE_ONE;
      if (draft.equipment.length === 0) errors.equipment = 'Choose at least one option.';
      break;
    case 'limitations': {
      const note = fitnessSectionSchema.shape.limitationsNote.safeParse(
        draft.limitationsNote.trim() || undefined,
      );
      if (!note.success) errors.limitationsNote = note.error.issues[0]?.message;
      break;
    }
    case 'nutrition':
      if (!draft.diet) errors.diet = CHOOSE_ONE;
      if (!draft.mealsPerDay) errors.mealsPerDay = CHOOSE_ONE;
      break;
  }
  return errors;
}

export const LIMITATIONS_MAX = LIMITATIONS_NOTE_MAX;

/** The first step that still needs an answer, or null when everything is valid. */
export function firstIncompleteStep(draft: OnboardingDraft): Step | null {
  return STEPS.find((step) => Object.keys(validateStep(step, draft)).length > 0) ?? null;
}

/**
 * The PATCH /me payload for a complete draft. Throws if any step is invalid, so a bug in the
 * flow can never send a partial or out-of-range profile.
 */
export function buildUpdate(draft: OnboardingDraft, timeZone: string): UpdateMeRequest {
  const incomplete = firstIncompleteStep(draft);
  if (incomplete) throw new Error(`Onboarding step "${incomplete}" is incomplete.`);
  const note = draft.limitationsNote.trim();

  return updateMeRequestSchema.parse({
    consents: { healthData: true },
    profile: {
      displayName: draft.displayName,
      ageYears: parseNumber(draft.age),
      sex: draft.sex ?? null,
      heightCm: roundTo(heightInCm(draft), 1),
      weightKg: roundTo(weightInKg(draft), 1),
      timeZone,
    },
    fitness: {
      goal: draft.goal,
      experience: draft.experience,
      activityLevel: draft.activityLevel,
      trainingDaysPerWeek: draft.trainingDaysPerWeek,
      sessionMinutes: draft.sessionMinutes,
      equipment: draft.equipment,
      injuries: draft.injuries,
      ...(note ? { limitationsNote: note } : {}),
    },
    diet: { preference: draft.diet, allergies: draft.allergies, mealsPerDay: draft.mealsPerDay },
    preferences: { units: draft.units },
  });
}

/** The device's IANA time zone, which defines the user's calendar day. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * A draft prefilled from the saved profile, in the user's units, for editing answers later.
 * Consent is already on record (it is required to have a profile at all).
 */
export function draftFromMe(me: MeResponse): OnboardingDraft {
  const { profile, fitness, diet } = me;
  const metric: OnboardingDraft = {
    ...initialDraft('metric'),
    healthConsent: me.consents.healthData !== null,
    displayName: profile?.displayName ?? '',
    age: profile ? String(profile.ageYears) : '',
    sex: profile ? profile.sex : undefined,
    heightCm: profile ? String(roundTo(profile.heightCm, 1)) : '',
    weight: profile?.weightKg ? String(roundTo(profile.weightKg, 1)) : '',
    goal: fitness?.goal,
    experience: fitness?.experience,
    activityLevel: fitness?.activityLevel,
    trainingDaysPerWeek: fitness?.trainingDaysPerWeek,
    sessionMinutes: fitness?.sessionMinutes,
    equipment: fitness?.equipment ?? [],
    injuries: fitness?.injuries ?? [],
    limitationsNote: fitness?.limitationsNote ?? '',
    diet: diet?.preference,
    allergies: diet?.allergies ?? [],
    mealsPerDay: diet?.mealsPerDay,
  };
  return withUnits(metric, me.preferences.units);
}

/** Adds or removes `value` from a multi-select answer. */
export function toggle<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
}
