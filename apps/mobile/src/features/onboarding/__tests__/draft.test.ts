import { updateMeRequestSchema } from '@fito/shared';
import {
  buildUpdate,
  draftFromMe,
  firstIncompleteStep,
  heightInCm,
  initialDraft,
  parseNumber,
  STEPS,
  toggle,
  validateStep,
  weightInKg,
  withUnits,
  type OnboardingDraft,
} from '../draft';

const COMPLETE: OnboardingDraft = {
  ...initialDraft(),
  healthConsent: true,
  displayName: ' Ada ',
  age: '29',
  sex: 'female',
  heightCm: '168',
  weight: '64,5',
  goal: 'build_muscle',
  experience: 'intermediate',
  activityLevel: 'moderate',
  trainingDaysPerWeek: 4,
  sessionMinutes: 60,
  equipment: ['barbell', 'dumbbell'],
  injuries: ['knee'],
  limitationsNote: '  Old ACL repair  ',
  diet: 'eggetarian',
  allergies: ['peanuts'],
  mealsPerDay: 4,
};

describe('number input', () => {
  it('accepts plain numbers and a decimal comma only', () => {
    expect(parseNumber('72.5')).toBe(72.5);
    expect(parseNumber('72,5')).toBe(72.5);
    expect(parseNumber(' 80 ')).toBe(80);
    for (const bad of ['', '-5', '1e3', '7O', '72.']) expect(parseNumber(bad)).toBeNaN();
  });
});

describe('validateStep', () => {
  it('blocks every step of an empty draft except the optional limitations', () => {
    const empty = initialDraft();
    const blocked = STEPS.filter((step) => Object.keys(validateStep(step, empty)).length > 0);
    expect(blocked).toEqual(STEPS.filter((step) => step !== 'limitations'));
  });

  it('passes every step of a complete draft', () => {
    expect(firstIncompleteStep(COMPLETE)).toBeNull();
  });

  it('requires consent before anything else', () => {
    expect(firstIncompleteStep({ ...COMPLETE, healthConsent: false })).toBe('consent');
  });

  it('enforces the minimum age with a clear message', () => {
    expect(validateStep('about', { ...COMPLETE, age: '15' }).age).toBe(
      'FITO is for people aged 16 and over.',
    );
    expect(validateStep('about', { ...COMPLETE, age: '' }).age).toBe('Enter your age.');
    expect(validateStep('about', { ...COMPLETE, displayName: '   ' }).displayName).toBe(
      'Tell us what to call you.',
    );
  });

  it('explains body ranges in the units the user chose', () => {
    expect(validateStep('body', { ...COMPLETE, heightCm: '300' }).height).toBe(
      'Enter a height between 120 and 230 cm.',
    );
    const imperial = {
      ...COMPLETE,
      units: 'imperial' as const,
      heightFt: '8',
      heightIn: '0',
      weight: '20',
    };
    const errors = validateStep('body', imperial);
    expect(errors.height).toBe('Enter a height between 3′11″ and 7′7″.');
    expect(errors.weight).toBe('Enter a weight between 67 and 661 lb.');
  });

  it('rejects 12 or more inches', () => {
    const draft = {
      ...COMPLETE,
      units: 'imperial' as const,
      heightFt: '5',
      heightIn: '12',
      weight: '150',
    };
    expect(heightInCm(draft)).toBeNaN();
  });

  it('requires at least one piece of equipment', () => {
    expect(validateStep('training', { ...COMPLETE, equipment: [] }).equipment).toBe(
      'Choose at least one option.',
    );
  });
});

describe('units', () => {
  it('converts what was typed when switching, in both directions', () => {
    const imperial = withUnits(COMPLETE, 'imperial');
    expect(imperial).toMatchObject({
      units: 'imperial',
      heightFt: '5',
      heightIn: '6',
      weight: '142.2',
    });
    const back = withUnits(imperial, 'metric');
    expect(back.heightCm).toBe('168');
    expect(back.weight).toBe('64.5');
  });

  it('leaves empty answers empty', () => {
    expect(withUnits(initialDraft(), 'imperial')).toMatchObject({
      heightFt: '',
      heightIn: '',
      weight: '',
    });
  });

  it('reads imperial answers as metric', () => {
    const draft = {
      ...COMPLETE,
      units: 'imperial' as const,
      heightFt: '5',
      heightIn: '11',
      weight: '180',
    };
    expect(heightInCm(draft)).toBeCloseTo(180.34, 2);
    expect(weightInKg(draft)).toBeCloseTo(81.65, 2);
  });
});

describe('buildUpdate', () => {
  it('produces a valid PATCH /me payload in metric', () => {
    const update = buildUpdate(COMPLETE, 'Asia/Kolkata');
    expect(updateMeRequestSchema.safeParse(update).success).toBe(true);
    expect(update).toEqual({
      consents: { healthData: true },
      profile: {
        displayName: 'Ada',
        ageYears: 29,
        sex: 'female',
        heightCm: 168,
        weightKg: 64.5,
        timeZone: 'Asia/Kolkata',
      },
      fitness: {
        goal: 'build_muscle',
        experience: 'intermediate',
        activityLevel: 'moderate',
        trainingDaysPerWeek: 4,
        sessionMinutes: 60,
        equipment: ['barbell', 'dumbbell'],
        injuries: ['knee'],
        limitationsNote: 'Old ACL repair',
      },
      diet: { preference: 'eggetarian', allergies: ['peanuts'], mealsPerDay: 4 },
      preferences: { units: 'metric' },
    });
  });

  it('sends "prefer not to say" as null, an unanswered sex too, and omits an empty note', () => {
    expect(buildUpdate({ ...COMPLETE, sex: null }, 'UTC').profile?.sex).toBeNull();
    expect(buildUpdate({ ...COMPLETE, sex: undefined }, 'UTC').profile?.sex).toBeNull();
    expect(buildUpdate({ ...COMPLETE, limitationsNote: '  ' }, 'UTC').fitness).not.toHaveProperty(
      'limitationsNote',
    );
  });

  it('converts imperial answers to rounded metric values', () => {
    const update = buildUpdate(
      { ...COMPLETE, units: 'imperial', heightFt: '5', heightIn: '11', weight: '180' },
      'UTC',
    );
    expect(update.profile).toMatchObject({ heightCm: 180.3, weightKg: 81.6 });
    expect(update.preferences).toEqual({ units: 'imperial' });
  });

  it('refuses to build from an incomplete draft', () => {
    expect(() => buildUpdate({ ...COMPLETE, goal: undefined }, 'UTC')).toThrow('"goal"');
  });
});

describe('draftFromMe', () => {
  const update = buildUpdate(COMPLETE, 'Asia/Kolkata');
  const me = {
    user: {
      id: 'a'.repeat(24),
      email: 'ada@example.com',
      emailVerified: true,
      onboardingCompleted: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    profile: update.profile!,
    fitness: update.fitness!,
    diet: update.diet!,
    preferences: { units: 'metric' as const },
    consents: { healthData: { grantedAt: '2026-12-19T09:00:00.000Z', policyVersion: '2026-12' } },
    targets: null,
  };

  it('prefills every answer, so saving unchanged answers sends the same profile', () => {
    expect(buildUpdate(draftFromMe(me), 'Asia/Kolkata')).toEqual(update);
  });

  it('prefills in the saved units', () => {
    const draft = draftFromMe({ ...me, preferences: { units: 'imperial' } });
    expect(draft).toMatchObject({
      units: 'imperial',
      heightFt: '5',
      heightIn: '6',
      weight: '142.2',
    });
    expect(buildUpdate(draft, 'UTC').profile).toMatchObject({ heightCm: 167.6, weightKg: 64.5 });
  });
});

describe('toggle', () => {
  it('adds and removes a value', () => {
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
  });
});
