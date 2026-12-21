import {
  apiErrorBodySchema,
  authSessionResponseSchema,
  calculateNutritionTargets,
  HEALTH_DATA_POLICY_VERSION,
  meResponseSchema,
  type UpdateMeRequest,
} from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as refresh } from '@/app/api/v1/auth/refresh/route';
import { GET as getMeRoute, PATCH as patchMeRoute } from '@/app/api/v1/me/route';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { CONSENT_REQUIRED, ME_LIMITS, updateMe } from '@/server/modules/me/service';
import { bearer, call, captureSideEffects, registerUser } from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
let effects: ReturnType<typeof captureSideEffects>;
const keys = generateAuthKeys();

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
});
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
  effects = captureSideEffects();
});

const PROFILE = {
  displayName: 'Ada',
  ageYears: 29,
  sex: 'female' as const,
  heightCm: 168,
  weightKg: 64.5,
  timeZone: 'Asia/Kolkata',
};
const FITNESS = {
  goal: 'build_muscle' as const,
  experience: 'intermediate' as const,
  activityLevel: 'moderate' as const,
  trainingDaysPerWeek: 4,
  sessionMinutes: 60,
  equipment: ['barbell' as const, 'dumbbell' as const],
  injuries: ['knee' as const],
  limitationsNote: 'Old ACL repair, avoid deep jumps.',
};
const DIET = { preference: 'eggetarian' as const, allergies: ['peanuts' as const], mealsPerDay: 4 };
const ONBOARDING: UpdateMeRequest = {
  consents: { healthData: true },
  profile: PROFILE,
  fitness: FITNESS,
  diet: DIET,
  preferences: { units: 'metric' },
};

const getMe = (token: string) => call(getMeRoute, undefined, bearer(token), 'GET');
const patchMe = (token: string, body: unknown) => call(patchMeRoute, body, bearer(token), 'PATCH');

async function patchOk(token: string, body: unknown) {
  const res = await patchMe(token, body);
  expect(res.status).toBe(200);
  return meResponseSchema.parse(await res.json());
}

describe('GET /me', () => {
  it('returns empty sections and no targets before onboarding', async () => {
    const { tokens } = await registerUser();
    const res = await getMe(tokens.accessToken);
    expect(res.status).toBe(200);
    const me = meResponseSchema.parse(await res.json());
    expect(me.user.onboardingCompleted).toBe(false);
    expect(me).toMatchObject({
      profile: null,
      fitness: null,
      diet: null,
      preferences: { units: 'metric' },
      consents: { healthData: null },
      targets: null,
    });
  });

  it('requires authentication', async () => {
    expect((await call(getMeRoute, undefined, {}, 'GET')).status).toBe(401);
    expect(
      (await call(patchMeRoute, { preferences: { units: 'imperial' } }, {}, 'PATCH')).status,
    ).toBe(401);
  });
});

describe('PATCH /me: onboarding', () => {
  it('saves every section, completes onboarding and calculates targets', async () => {
    const { tokens, user } = await registerUser();
    const me = await patchOk(tokens.accessToken, ONBOARDING);

    expect(me.user.onboardingCompleted).toBe(true);
    expect(me.profile).toEqual(PROFILE);
    expect(me.fitness).toEqual(FITNESS);
    expect(me.diet).toEqual(DIET);
    expect(me.consents.healthData?.policyVersion).toBe(HEALTH_DATA_POLICY_VERSION);

    const expected = calculateNutritionTargets({ ...PROFILE, ...FITNESS });
    expect(me.targets).toMatchObject({
      method: 'calculated',
      kcal: expected.kcal,
      proteinG: expected.proteinG,
      carbsG: expected.carbsG,
      fatG: expected.fatG,
      inputs: {
        weightKg: 64.5,
        bmr: expected.bmr,
        tdee: expected.tdee,
        goalAdjustmentPct: 10,
        flooredToMinimum: false,
      },
    });

    const { users, nutritionTargets, bodyMeasurements } = getCollections(db);
    const stored = await users.findOne({ _id: new ObjectId(user.id) });
    expect(stored?.onboardingCompletedAt).toBeInstanceOf(Date);
    expect(stored?.profile?.birthYear).toBe(new Date().getUTCFullYear() - 29);
    expect(await nutritionTargets.countDocuments({ userId: new ObjectId(user.id) })).toBe(1);
    expect(
      await bodyMeasurements.countDocuments({ userId: new ObjectId(user.id), weightKg: 64.5 }),
    ).toBe(1);

    // The completed flag travels with the session, so the app skips onboarding next launch.
    const rotated = await call(refresh, { refreshToken: tokens.refreshToken });
    expect(authSessionResponseSchema.parse(await rotated.json()).user.onboardingCompleted).toBe(
      true,
    );
  });

  it('refuses health information without consent, and stores nothing', async () => {
    const { tokens, user } = await registerUser();
    for (const body of [{ profile: PROFILE }, { fitness: FITNESS }, { diet: DIET }]) {
      const res = await patchMe(tokens.accessToken, body);
      expect(res.status).toBe(403);
      expect(apiErrorBodySchema.parse(await res.json()).error.message).toBe(CONSENT_REQUIRED);
    }
    const stored = await getCollections(db).users.findOne({ _id: new ObjectId(user.id) });
    expect(stored?.profile).toBeUndefined();
    expect(stored?.fitness).toBeUndefined();
    expect(await getCollections(db).bodyMeasurements.countDocuments()).toBe(0);
  });

  it('accepts sections in several requests and completes when the last one arrives', async () => {
    const { tokens } = await registerUser();
    const first = await patchOk(tokens.accessToken, {
      consents: { healthData: true },
      profile: PROFILE,
    });
    expect(first.user.onboardingCompleted).toBe(false);
    expect(first.targets).toBeNull();

    // Consent given earlier still counts.
    const second = await patchOk(tokens.accessToken, { fitness: FITNESS });
    expect(second.targets).toBeNull();

    const done = await patchOk(tokens.accessToken, { diet: DIET });
    expect(done.user.onboardingCompleted).toBe(true);
    expect(done.targets?.kcal).toBe(calculateNutritionTargets({ ...PROFILE, ...FITNESS }).kcal);
  });

  it('keeps the first consent time when consent is sent again', async () => {
    const { tokens } = await registerUser();
    const first = await patchOk(tokens.accessToken, ONBOARDING);
    const again = await patchOk(tokens.accessToken, { consents: { healthData: true } });
    expect(again.consents.healthData?.grantedAt).toBe(first.consents.healthData?.grantedAt);
  });

  it('calculates with the unspecified-sex constant when sex is not given', async () => {
    const { tokens, user } = await registerUser();
    const me = await patchOk(tokens.accessToken, {
      ...ONBOARDING,
      profile: { ...PROFILE, sex: null },
    });
    expect(me.profile?.sex).toBeNull();
    const withoutSex = { ...PROFILE, sex: undefined };
    expect(me.targets?.kcal).toBe(calculateNutritionTargets({ ...withoutSex, ...FITNESS }).kcal);
    const stored = await getCollections(db).users.findOne({ _id: new ObjectId(user.id) });
    expect(stored?.profile && 'sex' in stored.profile).toBe(false);
  });

  it('applies the safety floor and says so', async () => {
    const { tokens } = await registerUser();
    const me = await patchOk(tokens.accessToken, {
      ...ONBOARDING,
      profile: { ...PROFILE, ageYears: 80, heightCm: 150, weightKg: 40 },
      fitness: { ...FITNESS, goal: 'lose_fat', activityLevel: 'sedentary' },
    });
    expect(me.targets?.kcal).toBe(1200);
    expect(me.targets?.inputs?.flooredToMinimum).toBe(true);
  });
});

describe('PATCH /me: later changes', () => {
  it('recalculates today when the goal changes, replacing the same-day targets', async () => {
    const { tokens, user } = await registerUser();
    const before = await patchOk(tokens.accessToken, ONBOARDING);
    const after = await patchOk(tokens.accessToken, { fitness: { ...FITNESS, goal: 'lose_fat' } });

    expect(after.targets?.kcal).toBeLessThan(before.targets?.kcal ?? 0);
    expect(after.targets?.inputs?.goalAdjustmentPct).toBe(-20);
    expect(
      await getCollections(db).nutritionTargets.countDocuments({ userId: new ObjectId(user.id) }),
    ).toBe(1);
  });

  it('records a new weight once, and recalculates from it', async () => {
    const { tokens, user } = await registerUser();
    await patchOk(tokens.accessToken, ONBOARDING);
    await patchOk(tokens.accessToken, { profile: PROFILE }); // same weight: no new measurement
    const heavier = await patchOk(tokens.accessToken, { profile: { ...PROFILE, weightKg: 70 } });

    expect(heavier.profile?.weightKg).toBe(70);
    expect(heavier.targets?.inputs?.weightKg).toBe(70);
    expect(
      await getCollections(db).bodyMeasurements.countDocuments({ userId: new ObjectId(user.id) }),
    ).toBe(2);
  });

  it('changes units without touching targets', async () => {
    const { tokens } = await registerUser();
    const before = await patchOk(tokens.accessToken, ONBOARDING);
    const after = await patchOk(tokens.accessToken, { preferences: { units: 'imperial' } });
    expect(after.preferences.units).toBe('imperial');
    expect(after.targets).toEqual(before.targets);
    expect(after.profile?.heightCm).toBe(168); // still stored metric
  });

  it('uses the user’s own calendar day for the targets', async () => {
    const { user } = await registerUser();
    // 20:00 UTC on 19 Dec is already 20 Dec in Auckland (UTC+13 in December).
    const now = new Date('2026-12-19T20:00:00.000Z');
    const me = await updateMe(
      db,
      new ObjectId(user.id),
      { ...ONBOARDING, profile: { ...PROFILE, timeZone: 'Pacific/Auckland' } },
      now,
    );
    expect(me.targets?.effectiveFrom).toBe('2026-12-20');
  });
});

describe('PATCH /me: validation and ownership', () => {
  it('rejects implausible or malformed values with field details', async () => {
    const { tokens } = await registerUser();
    const res = await patchMe(tokens.accessToken, {
      consents: { healthData: true },
      profile: {
        ...PROFILE,
        ageYears: 15,
        heightCm: 400,
        displayName: '  ',
        timeZone: 'Mars/Base',
      },
      fitness: { ...FITNESS, trainingDaysPerWeek: 9, sessionMinutes: 50, equipment: [] },
      diet: { ...DIET, allergies: ['peanuts', 'peanuts'], mealsPerDay: 1 },
    });
    expect(res.status).toBe(400);
    const paths = (apiErrorBodySchema.parse(await res.json()).error.details ?? []).map(
      (d) => (d as { path: string }).path,
    );
    expect(paths).toEqual(
      expect.arrayContaining([
        'body.profile.ageYears',
        'body.profile.heightCm',
        'body.profile.displayName',
        'body.profile.timeZone',
        'body.fitness.trainingDaysPerWeek',
        'body.fitness.sessionMinutes',
        'body.fitness.equipment',
        'body.diet.allergies',
        'body.diet.mealsPerDay',
      ]),
    );
  });

  it('rejects an empty update and a refused consent', async () => {
    const { tokens } = await registerUser();
    expect((await patchMe(tokens.accessToken, {})).status).toBe(400);
    expect((await patchMe(tokens.accessToken, { consents: { healthData: false } })).status).toBe(
      400,
    );
  });

  it("cannot change another user's data or protected fields (IDOR, mass assignment)", async () => {
    const victim = await registerUser('victim@example.com');
    const attacker = await registerUser('attacker@example.com');
    await patchOk(victim.tokens.accessToken, ONBOARDING);
    const victimBefore = await getCollections(db).users.findOne({
      _id: new ObjectId(victim.user.id),
    });

    const me = await patchOk(attacker.tokens.accessToken, {
      ...ONBOARDING,
      profile: { ...PROFILE, displayName: 'Mallory' },
      _id: victim.user.id,
      userId: victim.user.id,
      id: victim.user.id,
      email: 'victim@example.com',
      status: 'disabled',
      passwordHash: 'x',
      emailVerifiedAt: new Date().toISOString(),
      user: { id: victim.user.id },
    });

    expect(me.user.id).toBe(attacker.user.id);
    expect(me.user.email).toBe('attacker@example.com');
    expect(me.user.emailVerified).toBe(false);
    const attackerDoc = await getCollections(db).users.findOne({
      _id: new ObjectId(attacker.user.id),
    });
    expect(attackerDoc?.status).toBe('active');
    expect(attackerDoc?.passwordHash).toMatch(/^\$argon2id\$/);

    const victimAfter = await getCollections(db).users.findOne({
      _id: new ObjectId(victim.user.id),
    });
    expect(victimAfter).toEqual(victimBefore);
    const victimMe = meResponseSchema.parse(await (await getMe(victim.tokens.accessToken)).json());
    expect(victimMe.profile?.displayName).toBe('Ada');
  });

  it('rate limits profile updates per user', async () => {
    const { tokens } = await registerUser();
    for (let i = 0; i < ME_LIMITS.updateUser.limit; i += 1) {
      expect((await patchMe(tokens.accessToken, { preferences: { units: 'metric' } })).status).toBe(
        200,
      );
    }
    const limited = await patchMe(tokens.accessToken, { preferences: { units: 'metric' } });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toMatch(/^\d+$/);
  }, 30_000);

  it('never writes health information to the logs', async () => {
    const { tokens } = await registerUser();
    await patchOk(tokens.accessToken, ONBOARDING);
    const logged = JSON.stringify(effects.logs);
    // Field names and distinctive values only: bare digits could appear inside random ids.
    for (const value of [
      '"Ada"',
      'weightKg',
      'heightCm',
      'ACL repair',
      'peanuts',
      '"knee"',
      'eggetarian',
      'build_muscle',
    ]) {
      expect(logged).not.toContain(value);
    }
    expect(effects.logs.some((r) => r.msg === 'profile updated')).toBe(true);
  });
});
