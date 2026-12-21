import { describe, expect, it } from 'vitest';
import {
  cmToFeetInches,
  feetInchesToCm,
  fitnessSectionSchema,
  formatHeight,
  localDateIn,
  localYearIn,
  profileSectionSchema,
  updateMeRequestSchema,
} from '../src';

const PROFILE = {
  displayName: 'Ada',
  ageYears: 29,
  sex: null,
  heightCm: 168,
  weightKg: 64.5,
  timeZone: 'Asia/Kolkata',
};
const FITNESS = {
  goal: 'recomp',
  experience: 'beginner',
  activityLevel: 'light',
  trainingDaysPerWeek: 3,
  sessionMinutes: 45,
  equipment: ['bodyweight'],
  injuries: [],
};

describe('profile section', () => {
  it('accepts a plausible profile and trims the name', () => {
    expect(profileSectionSchema.parse({ ...PROFILE, displayName: '  Ada ' }).displayName).toBe(
      'Ada',
    );
  });

  it('enforces the minimum age of 16 and plausible body ranges', () => {
    for (const bad of [
      { ageYears: 15 },
      { ageYears: 29.5 },
      { heightCm: 119 },
      { weightKg: 301 },
    ]) {
      expect(profileSectionSchema.safeParse({ ...PROFILE, ...bad }).success).toBe(false);
    }
  });

  it('gives readable range messages', () => {
    const result = profileSectionSchema.safeParse({ ...PROFILE, heightCm: 500 });
    expect(result.error?.issues[0]?.message).toBe('Enter a height between 120 and 230 cm.');
  });

  it('rejects control characters in names and unknown time zones', () => {
    expect(profileSectionSchema.safeParse({ ...PROFILE, displayName: 'A\u0000da' }).success).toBe(
      false,
    );
    expect(profileSectionSchema.safeParse({ ...PROFILE, timeZone: 'Mars/Olympus' }).success).toBe(
      false,
    );
  });
});

describe('fitness section', () => {
  it('requires equipment, distinct options and a listed session length', () => {
    expect(fitnessSectionSchema.safeParse(FITNESS).success).toBe(true);
    expect(fitnessSectionSchema.safeParse({ ...FITNESS, equipment: [] }).success).toBe(false);
    expect(fitnessSectionSchema.safeParse({ ...FITNESS, injuries: ['knee', 'knee'] }).success).toBe(
      false,
    );
    expect(fitnessSectionSchema.safeParse({ ...FITNESS, sessionMinutes: 50 }).success).toBe(false);
    expect(fitnessSectionSchema.safeParse({ ...FITNESS, trainingDaysPerWeek: 0 }).success).toBe(
      false,
    );
  });

  it('allows line breaks but not control characters in the limitations note', () => {
    expect(
      fitnessSectionSchema.safeParse({ ...FITNESS, limitationsNote: 'Left knee\nno jumps' })
        .success,
    ).toBe(true);
    expect(
      fitnessSectionSchema.safeParse({ ...FITNESS, limitationsNote: 'bell\u0007' }).success,
    ).toBe(false);
  });
});

describe('updateMeRequestSchema', () => {
  it('needs at least one section, and consent can only be granted', () => {
    expect(updateMeRequestSchema.safeParse({}).success).toBe(false);
    expect(updateMeRequestSchema.safeParse({ consents: { healthData: false } }).success).toBe(
      false,
    );
    expect(updateMeRequestSchema.safeParse({ preferences: { units: 'imperial' } }).success).toBe(
      true,
    );
  });

  it('strips fields that are not part of the contract', () => {
    const parsed = updateMeRequestSchema.parse({
      preferences: { units: 'metric' },
      userId: 'someone-else',
      email: 'x@example.com',
    });
    expect(parsed).toEqual({ preferences: { units: 'metric' } });
  });
});

describe('imperial heights', () => {
  it('converts between centimetres and feet + inches', () => {
    expect(cmToFeetInches(180)).toEqual({ feet: 5, inches: 11 });
    expect(cmToFeetInches(152.4)).toEqual({ feet: 5, inches: 0 });
    expect(feetInchesToCm(5, 11)).toBeCloseTo(180.34, 2);
  });

  it('never shows 12 inches', () => {
    // 182.6 cm is 71.89 in: rounds to 72 in, which is 6 ft 0 in, not 5 ft 12 in.
    expect(cmToFeetInches(182.6)).toEqual({ feet: 6, inches: 0 });
  });

  it('formats for display', () => {
    expect(formatHeight(180, 'metric')).toBe('180 cm');
    expect(formatHeight(180, 'imperial')).toBe('5′11″');
  });
});

describe('local dates', () => {
  it('uses the calendar day of the given time zone', () => {
    const at = new Date('2026-12-31T20:00:00.000Z');
    expect(localDateIn('UTC', at)).toBe('2026-12-31');
    expect(localDateIn('Asia/Kolkata', at)).toBe('2027-01-01');
    expect(localDateIn('America/Los_Angeles', at)).toBe('2026-12-31');
    expect(localYearIn('Pacific/Auckland', at)).toBe(2027);
  });
});
