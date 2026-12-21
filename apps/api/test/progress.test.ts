import {
  achievementsResponseSchema,
  addLocalDays,
  apiErrorBodySchema,
  bodyMeasurementSchema,
  bodyProgressSchema,
  goalsResponseSchema,
  localDateIn,
  measurementHistorySchema,
  meResponseSchema,
  mondayOf,
  nutritionTrendSchema,
  progressPhotoImageSchema,
  progressPhotoListSchema,
  progressPhotoSchema,
  strengthProgressSchema,
  trainingProgressSchema,
  type LogWorkoutRequest,
  type UpdateMeRequest,
} from '@fito/shared';
import { randomBytes } from 'node:crypto';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DELETE as deleteMeasurementRoute,
  PUT as putMeasurementRoute,
} from '@/app/api/v1/body/measurements/[id]/route';
import {
  GET as listMeasurementsRoute,
  POST as logMeasurementRoute,
} from '@/app/api/v1/body/measurements/route';
import { PUT as consentsRoute } from '@/app/api/v1/me/consents/route';
import { PATCH as patchMeRoute } from '@/app/api/v1/me/route';
import { GET as photoImageRoute } from '@/app/api/v1/progress-photos/[id]/image/route';
import { DELETE as deletePhotoRoute } from '@/app/api/v1/progress-photos/[id]/route';
import {
  GET as listPhotosRoute,
  POST as uploadPhotoRoute,
} from '@/app/api/v1/progress-photos/route';
import { GET as achievementsRoute } from '@/app/api/v1/progress/achievements/route';
import { GET as bodyRoute } from '@/app/api/v1/progress/body/route';
import { GET as getGoalsRoute, PUT as putGoalsRoute } from '@/app/api/v1/progress/goals/route';
import { GET as nutritionRoute } from '@/app/api/v1/progress/nutrition/route';
import { GET as strengthRoute } from '@/app/api/v1/progress/strength/route';
import { GET as trainingRoute } from '@/app/api/v1/progress/training/route';
import { POST as logWorkoutRoute } from '@/app/api/v1/workouts/route';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { inspectJpeg } from '@/server/storage/jpeg';
import { decrypt, encrypt } from '@/server/storage/media-store';
import { bearer, call, captureSideEffects, registerUser } from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
const keys = generateAuthKeys();
const MEDIA_KEY = randomBytes(32).toString('base64');
const TZ = 'Asia/Kolkata';

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
}, 60_000);
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys, MEDIA_ENCRYPTION_KEY: MEDIA_KEY });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
  captureSideEffects();
});

const ONBOARDING: UpdateMeRequest = {
  consents: { healthData: true },
  profile: {
    displayName: 'Ada',
    ageYears: 29,
    sex: 'female',
    heightCm: 168,
    weightKg: 64.5,
    timeZone: TZ,
  },
  fitness: {
    goal: 'lose_fat',
    experience: 'intermediate',
    activityLevel: 'moderate',
    trainingDaysPerWeek: 3,
    sessionMinutes: 60,
    equipment: ['barbell'],
    injuries: [],
  },
  diet: { preference: 'vegetarian', allergies: [], mealsPerDay: 3 },
  preferences: { units: 'metric' },
};

async function member(email = 'ada@example.com') {
  const { tokens, user } = await registerUser(email);
  const res = await call(patchMeRoute, ONBOARDING, bearer(tokens.accessToken), 'PATCH');
  expect(res.status).toBe(200);
  return { token: tokens.accessToken, userId: new ObjectId(user.id) };
}

type ParamRoute = (
  req: Request,
  ctx?: { params?: Promise<Record<string, string>> },
) => Promise<Response>;
const withId = (route: ParamRoute, id: string) => (req: Request) =>
  route(req, { params: Promise.resolve({ id }) });
const withUrl = (route: ParamRoute, url: string, id?: string) => (req: Request) =>
  route(new Request(`http://localhost${url}`, req), {
    params: Promise.resolve<Record<string, string>>(id ? { id } : {}),
  });
const errorOf = async (res: Response) => apiErrorBodySchema.parse(await res.json()).error;

const today = () => localDateIn(TZ, new Date());

const api = (token: string) => {
  const auth = bearer(token);
  const get = (route: ParamRoute, url: string, id?: string) =>
    call(withUrl(route, url, id), undefined, auth, 'GET');
  return {
    log: (body: unknown) => call(logMeasurementRoute, body, auth),
    list: (cursor?: string) =>
      get(listMeasurementsRoute, `/api/v1/body/measurements${cursor ? `?cursor=${cursor}` : ''}`),
    replace: (id: string, body: unknown) =>
      call(withId(putMeasurementRoute, id), body, auth, 'PUT'),
    remove: (id: string) => call(withId(deleteMeasurementRoute, id), undefined, auth, 'DELETE'),
    body: () => get(bodyRoute, '/api/v1/progress/body'),
    goals: () => get(getGoalsRoute, '/api/v1/progress/goals'),
    setGoal: (weightKg: number | null) => call(putGoalsRoute, { weightKg }, auth, 'PUT'),
    training: () => get(trainingRoute, '/api/v1/progress/training'),
    strength: () => get(strengthRoute, '/api/v1/progress/strength'),
    nutrition: (days?: string) =>
      get(nutritionRoute, `/api/v1/progress/nutrition${days ? `?days=${days}` : ''}`),
    achievements: () => get(achievementsRoute, '/api/v1/progress/achievements'),
    workout: (body: LogWorkoutRequest) => call(logWorkoutRoute, body, auth),
    consent: (body: unknown) => call(consentsRoute, body, auth, 'PUT'),
    upload: (body: unknown) => call(uploadPhotoRoute, body, auth),
    photos: (query = '') => get(listPhotosRoute, `/api/v1/progress-photos${query}`),
    image: (id: string, variant = 'thumb') =>
      get(photoImageRoute, `/api/v1/progress-photos/${id}/image?variant=${variant}`, id),
    deletePhoto: (id: string) => call(withId(deletePhotoRoute, id), undefined, auth, 'DELETE'),
  };
};

// Workouts --------------------------------------------------------------------------------------

let seq = 0;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function workout(exercises: LogWorkoutRequest['exercises'], ago = 2 * HOUR): LogWorkoutRequest {
  const start = Date.now() - ago;
  return {
    clientId: `progress_client_${String(++seq).padStart(6, '0')}`,
    name: 'Full body',
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(start + HOUR).toISOString(),
    exercises,
  };
}
const sets = (exerciseId: string, ...pairs: [number, number][]) => ({
  exerciseId,
  sets: pairs.map(([weightKg, reps]) => ({ type: 'working' as const, weightKg, reps })),
});

// A JPEG with the usual header segments, including EXIF (with a "GPS" marker) and a comment.
function seg(marker: number, payload: Buffer) {
  const length = Buffer.alloc(2);
  length.writeUInt16BE(payload.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, payload]);
}
function jpeg({ width = 640, height = 800, scan = 0x55 } = {}) {
  const sof = Buffer.alloc(15);
  sof[0] = 8;
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  sof[5] = 3;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    seg(
      0xe0,
      Buffer.from('JFIF\u0000\u0001\u0001\u0000\u0000\u0001\u0000\u0001\u0000\u0000', 'latin1'),
    ),
    seg(0xe1, Buffer.from('Exif\u0000\u0000GPS 51.5072N 0.1276W', 'latin1')),
    seg(0xe2, Buffer.from('ICC_PROFILE\u0000colours', 'latin1')),
    seg(0xfe, Buffer.from('Taken at home', 'latin1')),
    seg(0xdb, Buffer.alloc(65, 1)),
    seg(0xc0, sof),
    seg(0xda, Buffer.alloc(10, 0)),
    Buffer.alloc(400, scan),
    Buffer.from([0xff, 0xd9]),
  ]);
}
const photoBody = (overrides: Record<string, unknown> = {}) => ({
  pose: 'front',
  localDate: today(),
  image: { mimeType: 'image/jpeg', data: jpeg().toString('base64') },
  thumbnail: { mimeType: 'image/jpeg', data: jpeg({ width: 288, height: 360 }).toString('base64') },
  ...overrides,
});

// -----------------------------------------------------------------------------------------------

describe('authentication', () => {
  it('rejects every progress endpoint without a token', async () => {
    const id = new ObjectId().toHexString();
    const anon = [
      call(logMeasurementRoute, { localDate: '2026-12-01', weightKg: 70 }),
      call(withUrl(listMeasurementsRoute, '/api/v1/body/measurements'), undefined, {}, 'GET'),
      call(withId(putMeasurementRoute, id), { weightKg: 70 }, {}, 'PUT'),
      call(withId(deleteMeasurementRoute, id), undefined, {}, 'DELETE'),
      call(withUrl(bodyRoute, '/api/v1/progress/body'), undefined, {}, 'GET'),
      call(withUrl(getGoalsRoute, '/api/v1/progress/goals'), undefined, {}, 'GET'),
      call(putGoalsRoute, { weightKg: 60 }, {}, 'PUT'),
      call(withUrl(trainingRoute, '/api/v1/progress/training'), undefined, {}, 'GET'),
      call(withUrl(strengthRoute, '/api/v1/progress/strength'), undefined, {}, 'GET'),
      call(withUrl(nutritionRoute, '/api/v1/progress/nutrition'), undefined, {}, 'GET'),
      call(withUrl(achievementsRoute, '/api/v1/progress/achievements'), undefined, {}, 'GET'),
      call(uploadPhotoRoute, photoBody()),
      call(withUrl(listPhotosRoute, '/api/v1/progress-photos'), undefined, {}, 'GET'),
      call(
        withUrl(photoImageRoute, `/api/v1/progress-photos/${id}/image`, id),
        undefined,
        {},
        'GET',
      ),
      call(withId(deletePhotoRoute, id), undefined, {}, 'DELETE'),
    ];
    for (const res of await Promise.all(anon)) expect(res.status).toBe(401);
  });
});

describe('body measurements', () => {
  it('merges a day into one entry, and refreshes targets when the latest weight changes', async () => {
    const { token, userId } = await member();
    const a = api(token);

    // Onboarding already logged 64.5 kg today; a new weight for today updates that entry.
    const res = await a.log({ localDate: today(), weightKg: 63.84 });
    expect(res.status).toBe(201);
    let entry = bodyMeasurementSchema.parse(await res.json());
    expect(entry.weightKg).toBe(63.84);

    entry = bodyMeasurementSchema.parse(
      await (
        await a.log({ localDate: today(), circumferencesCm: { waist: 71.26, arms: 28 } })
      ).json(),
    );
    expect(entry).toMatchObject({
      weightKg: 63.84,
      circumferencesCm: { waist: 71.3, arms: 28, chest: null },
    });
    expect(await getCollections(db).bodyMeasurements.countDocuments({ userId })).toBe(1);

    const targets = await getCollections(db).nutritionTargets.findOne({ userId });
    expect(targets?.inputs?.weightKg).toBe(63.84);
  });

  it('keeps past days separate and never lets them become the latest weight', async () => {
    const { token, userId } = await member();
    const a = api(token);
    const yesterday = addLocalDays(today(), -1);
    expect((await a.log({ localDate: yesterday, weightKg: 70 })).status).toBe(201);
    expect(await getCollections(db).bodyMeasurements.countDocuments({ userId })).toBe(2);
    // The latest weight (for targets) is still today's 64.5.
    const targets = await getCollections(db).nutritionTargets.findOne({ userId });
    expect(targets?.inputs?.weightKg).toBe(64.5);
  });

  it('validates days and values', async () => {
    const { token } = await member();
    const a = api(token);
    const cases = [
      { localDate: addLocalDays(today(), 2), weightKg: 64 },
      { localDate: addLocalDays(today(), -800), weightKg: 64 },
      { localDate: today() },
      { localDate: today(), weightKg: 12 },
      { localDate: today(), circumferencesCm: { calves: 500 } },
    ];
    for (const body of cases) {
      const res = await a.log(body);
      expect(res.status).toBe(400);
      expect((await errorOf(res)).code).toBe('VALIDATION_ERROR');
    }
  });

  it('lists, replaces and deletes only your own entries', async () => {
    const ada = await member();
    const bob = await member('bob@example.com');
    const a = api(ada.token);
    for (let i = 1; i <= 3; i++)
      await a.log({ localDate: addLocalDays(today(), -i), weightKg: 64 + i });

    const page = measurementHistorySchema.parse(await (await a.list()).json());
    expect(page.items.map((e) => e.localDate)).toEqual([
      today(),
      addLocalDays(today(), -1),
      addLocalDays(today(), -2),
      addLocalDays(today(), -3),
    ]);
    expect(page.nextCursor).toBeNull();
    const target = page.items[1];
    if (!target) throw new Error('missing entry');

    // Someone else's entry is "not found", never "forbidden".
    expect((await api(bob.token).replace(target.id, { weightKg: 50 })).status).toBe(404);
    expect((await api(bob.token).remove(target.id)).status).toBe(404);
    const bobList = measurementHistorySchema.parse(await (await api(bob.token).list()).json());
    expect(bobList.items).toHaveLength(1);

    const replaced = bodyMeasurementSchema.parse(
      await (await a.replace(target.id, { circumferencesCm: { hips: 95 } })).json(),
    );
    expect(replaced).toMatchObject({ weightKg: null, circumferencesCm: { hips: 95 } });

    expect((await a.remove(target.id)).status).toBe(200);
    expect((await a.remove(target.id)).status).toBe(404);
    expect((await a.replace('not-an-id', { weightKg: 60 })).status).toBe(404);
  });

  it('pages history with a cursor', async () => {
    const { token } = await member();
    const a = api(token);
    for (let i = 1; i <= 34; i++)
      await a.log({ localDate: addLocalDays(today(), -i), weightKg: 60 });
    const first = measurementHistorySchema.parse(await (await a.list()).json());
    expect(first.items).toHaveLength(30);
    expect(first.nextCursor).not.toBeNull();
    const second = measurementHistorySchema.parse(
      await (await a.list(first.nextCursor ?? '')).json(),
    );
    expect(second.items).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    const ids = new Set([...first.items, ...second.items].map((e) => e.id));
    expect(ids.size).toBe(35);
  });
});

describe('body progress and goals', () => {
  it('returns one point per day and field, oldest first', async () => {
    const { token } = await member();
    const a = api(token);
    await a.log({
      localDate: addLocalDays(today(), -10),
      weightKg: 66,
      circumferencesCm: { waist: 74 },
    });
    await a.log({ localDate: addLocalDays(today(), -3), weightKg: 65.2, bodyFatPct: 24.4 });
    const body = bodyProgressSchema.parse(await (await a.body()).json());
    expect(body.localDate).toBe(today());
    expect(body.weight).toEqual([
      { localDate: addLocalDays(today(), -10), value: 66 },
      { localDate: addLocalDays(today(), -3), value: 65.2 },
      { localDate: today(), value: 64.5 },
    ]);
    expect(body.bodyFatPct).toEqual([{ localDate: addLocalDays(today(), -3), value: 24.4 }]);
    expect(body.measurements.waist).toEqual([{ localDate: addLocalDays(today(), -10), value: 74 }]);
    expect(body.measurements.chest).toEqual([]);
    expect(body.goal).toBeNull();
  });

  it('sets a goal from the latest weight, tracks milestones and clears it', async () => {
    const { token } = await member();
    const a = api(token);
    expect((await a.setGoal(64.3)).status).toBe(400); // too close to 64.5

    const set = goalsResponseSchema.parse(await (await a.setGoal(60.5)).json());
    expect(set.weight).toMatchObject({
      startKg: 64.5,
      targetKg: 60.5,
      startDate: today(),
      direction: 'lose',
      progressPct: 0,
    });

    await a.log({ localDate: today(), weightKg: 62.5 });
    const now = goalsResponseSchema.parse(await (await a.goals()).json());
    expect(now.weight).toMatchObject({ currentKg: 62.5, progressPct: 50, remainingKg: 2 });
    expect(now.weight?.milestones.map((m) => m.reachedOn)).toEqual([today(), today(), null, null]);
    const body = bodyProgressSchema.parse(await (await a.body()).json());
    expect(body.goal?.progressPct).toBe(50);

    expect(goalsResponseSchema.parse(await (await a.setGoal(null)).json())).toEqual({
      weight: null,
    });
    expect(goalsResponseSchema.parse(await (await a.goals()).json())).toEqual({ weight: null });
  });

  it('needs a logged weight before a goal can start', async () => {
    const { token, userId } = await member();
    await getCollections(db).bodyMeasurements.deleteMany({ userId });
    const res = await api(token).setGoal(60);
    expect(res.status).toBe(409);
  });
});

describe('training and strength progress', () => {
  it('buckets workouts by week and month and computes consistency and muscle focus', async () => {
    const { token } = await member();
    const a = api(token);
    for (const ago of [2 * HOUR, 7 * DAY, 8 * DAY, 15 * DAY]) {
      const res = await a.workout(
        workout([sets('back-squat', [100, 5], [100, 5]), sets('pull-up', [0, 8])], ago),
      );
      expect(res.status).toBe(201);
    }
    const t = trainingProgressSchema.parse(await (await a.training()).json());
    expect(t.weeks).toHaveLength(26);
    expect(t.months).toHaveLength(12);
    expect(t.weeks.at(-1)?.start).toBe(mondayOf(today()));
    expect(t.weeks.reduce((n, w) => n + w.sessions, 0)).toBe(4);
    expect(t.months.reduce((n, m) => n + m.sessions, 0)).toBe(4);
    expect(t.totals).toMatchObject({ sessions: 4, volumeKg: 4000, durationSec: 4 * 3600 });
    expect(t.weeklyTarget).toBe(3);
    expect(t.consistency.weeks).toBe(12);
    expect(t.consistency.weeksOnTarget).toBe(0); // never 3 days in one week
    expect(t.consistency.weeksTrained).toBeGreaterThanOrEqual(1);
    expect(t.streakWeeks).toBeGreaterThanOrEqual(2);
    expect(t.bestStreakWeeks).toBeGreaterThanOrEqual(t.streakWeeks);
    expect(t.muscleSets.map((m) => m.label)).toEqual(['Quads', 'Back']);
    expect(t.muscleSets[0]?.sets).toBe(8);
  });

  it('lists trained exercises with records and a trend, and nothing for others', async () => {
    const ada = await member();
    const bob = await member('bob@example.com');
    const a = api(ada.token);
    await a.workout(workout([sets('deadlift', [100, 5])], 3 * DAY));
    await a.workout(workout([sets('deadlift', [110, 5]), sets('pull-up', [0, 10])], 2 * HOUR));
    const s = strengthProgressSchema.parse(await (await a.strength()).json());
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['deadlift', 'pull-up']);
    const deadlift = s.exercises[0];
    expect(deadlift).toMatchObject({
      name: 'Deadlift',
      tracking: 'load',
      sessions: 2,
      bestWeightKg: 110,
    });
    expect(deadlift?.trend).toHaveLength(2);
    // From the stored (rounded) estimated 1RMs: 116.7 → 128.3 kg.
    expect(deadlift?.changePct).toBeCloseTo(10, 0);
    expect(s.exercises[1]).toMatchObject({ tracking: 'reps', bestReps: 10, changePct: null });

    const empty = strengthProgressSchema.parse(await (await api(bob.token).strength()).json());
    expect(empty.exercises).toEqual([]);
  });
});

describe('nutrition trend', () => {
  it('totals the diary per day against the targets in force', async () => {
    const ada = await member();
    const bob = await member('bob@example.com');
    const targets = await getCollections(db).nutritionTargets.findOne({ userId: ada.userId });
    if (!targets) throw new Error('no targets');
    const entry = (userId: ObjectId, localDate: string, kcal: number, proteinG: number) => ({
      _id: new ObjectId(),
      userId,
      localDate,
      loggedAt: new Date(),
      meal: 'lunch' as const,
      name: 'Dal and rice',
      grams: 300,
      nutrients: { kcal, proteinG, carbsG: 50, fatG: 10, fiberG: 4 },
      source: 'manual' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await getCollections(db).foodLogEntries.insertMany([
      entry(ada.userId, today(), targets.kcal * 0.6, targets.proteinG * 0.6),
      entry(ada.userId, today(), targets.kcal * 0.4, targets.proteinG * 0.4),
      entry(ada.userId, addLocalDays(today(), -1), targets.kcal * 0.5, 20),
      entry(bob.userId, today(), 5000, 300),
    ]);

    const t = nutritionTrendSchema.parse(await (await api(ada.token).nutrition('7')).json());
    expect(t.days).toHaveLength(7);
    expect(t.days.at(-1)).toMatchObject({
      localDate: today(),
      entries: 2,
      kcal: Math.round(targets.kcal),
    });
    expect(t.days.at(-1)?.target?.kcal).toBe(targets.kcal);
    // Targets start on the onboarding day: yesterday had none yet.
    expect(t.days.at(-2)).toMatchObject({ entries: 1, target: null });
    expect(t.adherence).toEqual({
      loggedDays: 2,
      daysWithTarget: 1,
      kcalOnTargetDays: 1,
      proteinHitDays: 1,
    });
    expect(t.averages?.carbsG).toBe(75);

    const def = nutritionTrendSchema.parse(await (await api(ada.token).nutrition()).json());
    expect(def.days).toHaveLength(30);
    expect((await api(ada.token).nutrition('365')).status).toBe(400);
  });
});

describe('achievements', () => {
  it('awards from logged data and lists records and PRs', async () => {
    const { token } = await member();
    const a = api(token);
    const before = achievementsResponseSchema.parse(await (await a.achievements()).json());
    const byId = (r: typeof before) => Object.fromEntries(r.achievements.map((x) => [x.id, x]));
    expect(byId(before)['first-workout']?.achieved).toBe(false);
    expect(byId(before)['weigh-in-first']).toMatchObject({ achieved: true, achievedOn: today() });

    await a.workout(workout([sets('deadlift', [100, 5])], 2 * DAY));
    await a.workout(workout([sets('deadlift', [120, 5])], 2 * HOUR));
    const after = achievementsResponseSchema.parse(await (await a.achievements()).json());
    expect(byId(after)['first-workout']?.achieved).toBe(true);
    expect(byId(after)['first-pr']).toMatchObject({ achieved: true, achievedOn: today() });
    expect(after.records).toHaveLength(1);
    expect(after.records[0]).toMatchObject({
      exerciseId: 'deadlift',
      weightKg: { value: 120, reps: 5 },
    });
    expect(after.recentPrs.length).toBeGreaterThan(0);
    expect(after.recentPrs.find((pr) => pr.type === 'weight')).toMatchObject({
      exerciseId: 'deadlift',
      value: 120,
      previous: 100,
    });
  });
});

describe('progress photos', () => {
  it('needs the storage consent', async () => {
    const { token } = await member();
    const res = await api(token).upload(photoBody());
    expect(res.status).toBe(403);
  });

  it('answers 503 without an encryption key and stores nothing', async () => {
    const { token } = await member();
    expect((await api(token).consent({ storeBodyPhotos: true })).status).toBe(200);
    await useServerEnv({ MONGODB_URI: mongo.uri, ...keys });
    db = await getDb();
    const res = await api(token).upload(photoBody());
    expect(res.status).toBe(503);
    expect(await getCollections(db).mediaObjects.countDocuments()).toBe(0);
  });

  it('stores photos encrypted, without metadata, and returns them only to their owner', async () => {
    const ada = await member();
    const bob = await member('bob@example.com');
    const a = api(ada.token);
    const me = meResponseSchema.parse(await (await a.consent({ storeBodyPhotos: true })).json());
    expect(me.consents.storeBodyPhotos?.policyVersion).toBe('2026-12');

    const res = await a.upload(photoBody());
    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const photo = progressPhotoSchema.parse(await res.json());
    expect(photo).toMatchObject({ pose: 'front', localDate: today(), width: 640, height: 800 });

    // At rest: ciphertext only. Neither the scan data nor the EXIF text appear.
    const stored = await getCollections(db).mediaObjects.find({ userId: ada.userId }).toArray();
    expect(stored).toHaveLength(2);
    for (const doc of stored) {
      const raw = Buffer.from(doc.data.buffer);
      expect(raw.includes(Buffer.alloc(40, 0x55))).toBe(false);
      expect(raw.includes(Buffer.from('GPS'))).toBe(false);
    }

    // Back to the owner: decrypted, with EXIF and comments removed and the colour profile kept.
    for (const variant of ['thumb', 'full']) {
      const img = await a.image(photo.id, variant);
      expect(img.status).toBe(200);
      expect(img.headers.get('cache-control')).toBe('private, no-store');
      const body = progressPhotoImageSchema.parse(await img.json());
      const bytes = Buffer.from(body.data, 'base64');
      expect(bytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
      expect(bytes.includes(Buffer.from('Exif'))).toBe(false);
      expect(bytes.includes(Buffer.from('Taken at home'))).toBe(false);
      expect(bytes.includes(Buffer.from('ICC_PROFILE'))).toBe(true);
    }

    // Anyone else: not found, for the image, the list and deletion.
    const b = api(bob.token);
    expect((await b.image(photo.id)).status).toBe(404);
    expect(progressPhotoListSchema.parse(await (await b.photos()).json()).photos).toEqual([]);
    expect((await b.deletePhoto(photo.id)).status).toBe(404);

    const list = progressPhotoListSchema.parse(await (await a.photos()).json());
    expect(list).toMatchObject({ total: 1, nextCursor: null });
    expect(list.photos[0]?.id).toBe(photo.id);
    expect(
      progressPhotoListSchema.parse(await (await a.photos('?pose=back')).json()).photos,
    ).toEqual([]);

    expect((await a.deletePhoto(photo.id)).status).toBe(200);
    expect(await getCollections(db).mediaObjects.countDocuments({ userId: ada.userId })).toBe(0);
    expect((await a.image(photo.id)).status).toBe(404);
  });

  it('rejects files that are not JPEGs, and days outside the window', async () => {
    const { token } = await member();
    const a = api(token);
    await a.consent({ storeBodyPhotos: true });
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(200, 1),
    ]);
    const fake = await a.upload(
      photoBody({ image: { mimeType: 'image/jpeg', data: png.toString('base64') } }),
    );
    expect(fake.status).toBe(400);
    expect((await a.upload(photoBody({ localDate: addLocalDays(today(), 3) }))).status).toBe(400);
    expect(await getCollections(db).mediaObjects.countDocuments()).toBe(0);
  });

  it('deletes every photo when the consent is withdrawn', async () => {
    const { token, userId } = await member();
    const a = api(token);
    await a.consent({ storeBodyPhotos: true });
    for (const pose of ['front', 'side', 'back'])
      expect((await a.upload(photoBody({ pose }))).status).toBe(201);
    expect(await getCollections(db).progressPhotos.countDocuments({ userId })).toBe(3);

    const me = meResponseSchema.parse(await (await a.consent({ storeBodyPhotos: false })).json());
    expect(me.consents.storeBodyPhotos).toBeNull();
    expect(await getCollections(db).progressPhotos.countDocuments({ userId })).toBe(0);
    expect(await getCollections(db).mediaObjects.countDocuments({ userId })).toBe(0);
    expect((await a.upload(photoBody())).status).toBe(403);
    // The food-photo consent is untouched by this request.
    expect(me.consents.aiFoodPhotos).toBeNull();
  });

  it('cannot be read with ciphertext moved to another account', async () => {
    const ada = await member();
    const bob = await member('bob@example.com');
    for (const t of [ada.token, bob.token]) await api(t).consent({ storeBodyPhotos: true });
    const mine = progressPhotoSchema.parse(await (await api(ada.token).upload(photoBody())).json());
    const theirs = progressPhotoSchema.parse(
      await (await api(bob.token).upload(photoBody({ pose: 'back' }))).json(),
    );
    // Simulate a database-level swap: Bob's photo now points at Ada's encrypted thumbnail.
    const { progressPhotos, mediaObjects } = getCollections(db);
    const adaPhoto = await progressPhotos.findOne({ _id: new ObjectId(mine.id) });
    const adaThumb = await mediaObjects.findOne({ _id: adaPhoto?.thumbMediaId });
    if (!adaThumb) throw new Error('missing thumb');
    const moved = { ...adaThumb, _id: new ObjectId(), userId: bob.userId };
    await mediaObjects.insertOne(moved);
    await progressPhotos.updateOne(
      { _id: new ObjectId(theirs.id) },
      { $set: { thumbMediaId: moved._id } },
    );
    const res = await api(bob.token).image(theirs.id);
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('Exif');
  });
});

describe('storage primitives', () => {
  it('encrypts with authenticated data', () => {
    const key = randomBytes(32);
    const sealed = encrypt(key, Buffer.from('private'), Buffer.from('owner-a'));
    expect(decrypt(key, sealed, Buffer.from('owner-a')).toString()).toBe('private');
    expect(() => decrypt(key, sealed, Buffer.from('owner-b'))).toThrow();
    expect(() => decrypt(randomBytes(32), sealed, Buffer.from('owner-a'))).toThrow();
  });

  it('reads JPEG size and strips metadata, and rejects other files', () => {
    const cleaned = inspectJpeg(jpeg({ width: 1200, height: 1600 }));
    expect([cleaned.width, cleaned.height]).toEqual([1200, 1600]);
    expect(cleaned.bytes.includes(Buffer.from('Exif'))).toBe(false);
    expect(cleaned.bytes.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    expect(() => inspectJpeg(Buffer.from('not an image at all'))).toThrow();
    expect(() => inspectJpeg(jpeg().subarray(0, 30))).toThrow();
    // A JPEG header with no frame (no size) before the scan is refused.
    expect(() =>
      inspectJpeg(
        Buffer.concat([
          Buffer.from([0xff, 0xd8]),
          seg(0xda, Buffer.alloc(10)),
          Buffer.from([0xff, 0xd9]),
        ]),
      ),
    ).toThrow();
  });
});
