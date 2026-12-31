/**
 * POST /api/v1/me/delete and the safeguards around it, against an in-memory MongoDB with fake
 * users and a fake AI client only.
 */
import {
  apiErrorBodySchema,
  deleteAccountResponseSchema,
  type UpdateMeRequest,
} from '@fito/shared';
import { Collection, ObjectId, type Db } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as refreshRoute } from '@/app/api/v1/auth/refresh/route';
import { POST as deleteRoute } from '@/app/api/v1/me/delete/route';
import { PUT as consentsRoute } from '@/app/api/v1/me/consents/route';
import { GET as getMeRoute, PATCH as patchMeRoute } from '@/app/api/v1/me/route';
import { POST as scanRoute } from '@/app/api/v1/scans/food/route';
import { setAiClient, type AiClient } from '@/server/ai/gemini';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { remainingRecords } from '@/server/modules/account/purge';
import { ACCOUNT_LIMITS, DELETE_MESSAGES } from '@/server/modules/account/service';
import {
  bearer,
  call,
  captureSideEffects,
  loginUser,
  PASSWORD,
  registerUser,
} from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
let effects: ReturnType<typeof captureSideEffects>;
const keys = generateAuthKeys();

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  setAiClient(undefined);
  await mongo.stop();
  await useServerEnv({});
});
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
  effects = captureSideEffects();
  setAiClient(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const A_EMAIL = 'delete-me@example.com';
const B_EMAIL = 'keep-me@example.com';

const ONBOARDING: UpdateMeRequest = {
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
    equipment: ['barbell'],
    injuries: [],
  },
  diet: { preference: 'vegetarian', allergies: [], mealsPerDay: 3 },
  preferences: { units: 'metric' },
};

/** A registered, onboarded user (profile, targets and a weight entry exist). */
async function onboardedUser(email: string) {
  const session = await registerUser(email);
  const res = await call(patchMeRoute, ONBOARDING, bearer(session.tokens.accessToken), 'PATCH');
  expect(res.status).toBe(200);
  return { ...session, userId: new ObjectId(session.user.id) };
}

/** Extra records in collections onboarding does not touch. */
async function seedMore(userId: ObjectId) {
  const c = getCollections(db);
  const now = new Date();
  await c.mediaObjects.insertOne({ userId, kind: 'progress_photo', createdAt: now } as never);
  await c.progressPhotos.insertOne({ userId, pose: 'front', localDate: '2026-12-20' } as never);
  await c.foods.insertOne({ ownerId: userId, source: 'user', name: `Dal ${userId}` } as never);
  await c.workoutSessions.insertOne({ userId, clientId: `c-${userId}`, startedAt: now } as never);
  await c.aiRequests.insertOne({ userId, feature: 'body_scan', createdAt: now } as never);
}

const deleteAccount = (token: string, body: unknown = { password: PASSWORD, confirm: 'DELETE' }) =>
  call(deleteRoute, body, bearer(token));
const getMe = (token: string) => call(getMeRoute, undefined, bearer(token), 'GET');
const errorOf = async (res: Response) => apiErrorBodySchema.parse(await res.json()).error;

/** Makes deleteMany on one collection fail until restored. */
function breakDeletes(collectionName: string) {
  const original = Collection.prototype.deleteMany;
  return vi.spyOn(Collection.prototype, 'deleteMany').mockImplementation(function (
    this: Collection,
    ...args: Parameters<Collection['deleteMany']>
  ) {
    if (this.collectionName === collectionName)
      return Promise.reject(new Error('simulated outage'));
    return original.apply(this, args);
  });
}

describe('POST /me/delete', () => {
  it('deletes the account and every record of it, and nothing of anyone else', async () => {
    const a = await onboardedUser(A_EMAIL);
    const b = await onboardedUser(B_EMAIL);
    await seedMore(a.userId);
    await seedMore(b.userId);
    const bBefore = await remainingRecords(db, b.userId);
    expect(Object.keys(await remainingRecords(db, a.userId)).length).toBeGreaterThan(5);

    const res = await deleteAccount(a.tokens.accessToken);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(deleteAccountResponseSchema.parse(await res.json())).toEqual({ deleted: true });
    expect(await remainingRecords(db, a.userId)).toEqual({});
    expect(await remainingRecords(db, b.userId)).toEqual(bBefore);
    expect((await getMe(b.tokens.accessToken)).status).toBe(200);
  });

  it('ends access at once: the old access and refresh tokens stop working', async () => {
    const a = await onboardedUser(A_EMAIL);
    expect((await deleteAccount(a.tokens.accessToken)).status).toBe(200);

    expect((await getMe(a.tokens.accessToken)).status).toBe(401);
    const refreshed = await call(refreshRoute, { refreshToken: a.tokens.refreshToken });
    expect(refreshed.status).toBe(401);
    expect((await loginUser(A_EMAIL)).status).toBe(401);
  });

  it('lets the email be used for a new account afterwards', async () => {
    const a = await onboardedUser(A_EMAIL);
    expect((await deleteAccount(a.tokens.accessToken)).status).toBe(200);
    const again = await registerUser(A_EMAIL);
    expect(again.user.id).not.toBe(a.user.id);
  });

  it('keeps everything on a wrong password, without ending the session', async () => {
    const a = await onboardedUser(A_EMAIL);
    const before = await remainingRecords(db, a.userId);

    const res = await deleteAccount(a.tokens.accessToken, {
      password: 'not my password',
      confirm: 'DELETE',
    });

    expect(res.status).toBe(403);
    expect(await errorOf(res)).toMatchObject({
      code: 'FORBIDDEN',
      message: DELETE_MESSAGES.wrongPassword,
    });
    expect(await remainingRecords(db, a.userId)).toEqual(before);
    expect((await getMe(a.tokens.accessToken)).status).toBe(200);
    const account = await getCollections(db).users.findOne({ _id: a.userId });
    expect(account?.status).toBe('active');
  });

  it('limits password attempts', async () => {
    const a = await onboardedUser(A_EMAIL);
    const wrong = { password: 'not my password', confirm: 'DELETE' };
    for (let i = 0; i < ACCOUNT_LIMITS.deleteUser.limit; i++)
      expect((await deleteAccount(a.tokens.accessToken, wrong)).status).toBe(403);
    const limited = await deleteAccount(a.tokens.accessToken);
    expect(limited.status).toBe(429);
    expect(await getCollections(db).users.countDocuments({ _id: a.userId })).toBe(1);
  });

  it('needs a session, the password and the typed confirmation', async () => {
    const a = await onboardedUser(A_EMAIL);
    expect((await call(deleteRoute, { password: PASSWORD, confirm: 'DELETE' })).status).toBe(401);
    expect((await deleteAccount(a.tokens.accessToken, { password: PASSWORD })).status).toBe(400);
    expect((await deleteAccount(a.tokens.accessToken, { confirm: 'DELETE' })).status).toBe(400);
    expect(
      (await deleteAccount(a.tokens.accessToken, { password: PASSWORD, confirm: 'delete' })).status,
    ).toBe(400);
    expect(await getCollections(db).users.countDocuments({ _id: a.userId })).toBe(1);
  });

  it('ignores any account named in the body: it is always the caller', async () => {
    const a = await onboardedUser(A_EMAIL);
    const b = await onboardedUser(B_EMAIL);
    const res = await deleteAccount(a.tokens.accessToken, {
      password: PASSWORD,
      confirm: 'DELETE',
      userId: b.user.id,
      email: B_EMAIL,
    });
    expect(res.status).toBe(200);
    expect(await getCollections(db).users.countDocuments({ _id: b.userId })).toBe(1);
    expect(await getCollections(db).users.countDocuments({ _id: a.userId })).toBe(0);
  });

  it('logs ids and counts, never the email', async () => {
    const a = await onboardedUser(A_EMAIL);
    await deleteAccount(a.tokens.accessToken);
    const deleted = effects.logs.find((l) => l.msg === 'account deleted');
    expect(deleted).toBeDefined();
    expect(JSON.stringify(effects.logs.filter((l) => l.msg.startsWith('account')))).not.toContain(
      A_EMAIL,
    );
  });
});

describe('a deletion that cannot finish', () => {
  it('is never reported as success, keeps the account locked, and finishes at the next sign-in', async () => {
    const a = await onboardedUser(A_EMAIL);
    await seedMore(a.userId);
    const outage = breakDeletes('media_objects');

    const res = await deleteAccount(a.tokens.accessToken);
    expect(res.status).toBe(503);
    expect(await errorOf(res)).toMatchObject({ message: DELETE_MESSAGES.incomplete });
    expect(effects.logs.some((l) => l.msg === 'account deletion incomplete')).toBe(true);

    // Locked: the account cannot be used, but the deletion can still be found and finished.
    const account = await getCollections(db).users.findOne({ _id: a.userId });
    expect(account?.status).toBe('pending_deletion');
    expect((await getMe(a.tokens.accessToken)).status).toBe(401);
    expect(await remainingRecords(db, a.userId)).toMatchObject({ mediaObjects: 1, users: 1 });

    // Still failing: signing in says so.
    const stillDeleting = await loginUser(A_EMAIL);
    expect(stillDeleting.status).toBe(503);
    expect(await errorOf(stillDeleting)).toMatchObject({ message: DELETE_MESSAGES.stillDeleting });

    // Database back: the next sign-in with the right password finishes the deletion.
    outage.mockRestore();
    const done = await loginUser(A_EMAIL);
    expect(done.status).toBe(401);
    expect(await errorOf(done)).toMatchObject({ message: DELETE_MESSAGES.deleted });
    expect(await remainingRecords(db, a.userId)).toEqual({});
  });

  it('does not reveal the locked state to someone with the wrong password', async () => {
    const a = await onboardedUser(A_EMAIL);
    const outage = breakDeletes('media_objects');
    await seedMore(a.userId);
    expect((await deleteAccount(a.tokens.accessToken)).status).toBe(503);
    outage.mockRestore();

    const res = await loginUser(A_EMAIL, 'not my password');
    expect(res.status).toBe(401);
    expect((await errorOf(res)).message).not.toBe(DELETE_MESSAGES.deleted);
    expect(await getCollections(db).users.countDocuments({ _id: a.userId })).toBe(1);
  });

  it('is finished by a sign-up with the same email', async () => {
    const a = await onboardedUser(A_EMAIL);
    await seedMore(a.userId);
    const outage = breakDeletes('media_objects');
    expect((await deleteAccount(a.tokens.accessToken)).status).toBe(503);
    outage.mockRestore();

    const fresh = await registerUser(A_EMAIL);
    expect(fresh.user.id).not.toBe(a.user.id);
    expect(await remainingRecords(db, a.userId)).toEqual({});
  });
});

describe('a request that writes while its account is deleted', () => {
  it('leaves nothing behind (an AI scan finishing after the deletion)', async () => {
    const a = await onboardedUser(A_EMAIL);
    const consent = await call(
      consentsRoute,
      { aiFoodPhotos: true },
      bearer(a.tokens.accessToken),
      'PUT',
    );
    expect(consent.status).toBe(200);

    // Gemini "thinks" while the user deletes the account from another request.
    const slowAi: AiClient = {
      async generateStructured() {
        expect((await deleteAccount(a.tokens.accessToken)).status).toBe(200);
        return {
          value: {
            foodDetected: true,
            items: [
              {
                name: 'Dal tadka',
                portion: '1 katori',
                grams: 150,
                per100g: { kcal: 116, proteinG: 6.8, carbsG: 15.5, fatG: 3.2, fiberG: 3.6 },
                confidence: 0.8,
                uncertainty: null,
              },
            ],
            notes: null,
          },
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      },
    };
    setAiClient(slowAi);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
    await call(
      scanRoute,
      { image: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } },
      bearer(a.tokens.accessToken),
    );

    // The scan wrote its records after the purge; the after-write guard removed them.
    expect(await remainingRecords(db, a.userId)).toEqual({});
    const cleanup = effects.logs.find(
      (l) => l.msg === 'account deleted' && l.trigger === 'late write',
    );
    expect(cleanup?.deleted).toMatchObject({ aiRequests: 1, foodScans: 1 });
  });

  it('costs an active account nothing but a read', async () => {
    const a = await onboardedUser(A_EMAIL);
    const before = await remainingRecords(db, a.userId);
    const res = await call(
      patchMeRoute,
      { preferences: { units: 'imperial' } },
      bearer(a.tokens.accessToken),
      'PATCH',
    );
    expect(res.status).toBe(200);
    expect(await remainingRecords(db, a.userId)).toEqual(before);
    expect(effects.logs.some((l) => l.trigger === 'late write')).toBe(false);
  });
});
