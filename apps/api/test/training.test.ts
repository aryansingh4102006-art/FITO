import {
  apiErrorBodySchema,
  exerciseProgressSchema,
  lastPerformanceSchema,
  localDateIn,
  PLAN_TEMPLATES,
  trainingSummarySchema,
  workoutHistorySchema,
  workoutPlanListSchema,
  workoutPlanSchema,
  workoutSessionSchema,
  type LogWorkoutRequest,
  type SavePlanRequest,
  type UpdateMeRequest,
} from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as progressRoute } from '@/app/api/v1/exercises/[id]/progress/route';
import { GET as lastPerformanceRoute } from '@/app/api/v1/exercises/last-performance/route';
import { PATCH as patchMeRoute } from '@/app/api/v1/me/route';
import { GET as summaryRoute } from '@/app/api/v1/training/summary/route';
import { POST as activateRoute } from '@/app/api/v1/workout-plans/[id]/activate/route';
import {
  DELETE as deletePlanRoute,
  GET as getPlanRoute,
  PUT as putPlanRoute,
} from '@/app/api/v1/workout-plans/[id]/route';
import { GET as listPlansRoute, POST as createPlanRoute } from '@/app/api/v1/workout-plans/route';
import {
  DELETE as deleteWorkoutRoute,
  GET as getWorkoutRoute,
} from '@/app/api/v1/workouts/[id]/route';
import { GET as historyRoute, POST as logRoute } from '@/app/api/v1/workouts/route';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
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

async function lifter(email = 'lifter@example.com') {
  const { tokens, user } = await registerUser(email);
  const res = await call(patchMeRoute, ONBOARDING, bearer(tokens.accessToken), 'PATCH');
  expect(res.status).toBe(200);
  return { token: tokens.accessToken, userId: user.id };
}

type ParamRoute = (
  req: Request,
  ctx?: { params?: Promise<Record<string, string>> },
) => Promise<Response>;
const withId = (route: ParamRoute, id: string) => (req: Request) =>
  route(req, { params: Promise.resolve({ id }) });
const withUrl = (route: ParamRoute, url: string) => (req: Request) =>
  route(new Request(`http://localhost${url}`, req));

const errorOf = async (res: Response) => apiErrorBodySchema.parse(await res.json()).error;

const ppl: SavePlanRequest = {
  name: PLAN_TEMPLATES.ppl.name,
  split: 'ppl',
  days: PLAN_TEMPLATES.ppl.days,
};

const api = (token: string) => ({
  createPlan: (body: unknown) => call(createPlanRoute, body, bearer(token)),
  listPlans: () => call(listPlansRoute, undefined, bearer(token), 'GET'),
  getPlan: (id: string) => call(withId(getPlanRoute, id), undefined, bearer(token), 'GET'),
  putPlan: (id: string, body: unknown) =>
    call(withId(putPlanRoute, id), body, bearer(token), 'PUT'),
  deletePlan: (id: string) => call(withId(deletePlanRoute, id), undefined, bearer(token), 'DELETE'),
  activate: (id: string) => call(withId(activateRoute, id), undefined, bearer(token)),
  log: (body: unknown) => call(logRoute, body, bearer(token)),
  history: (cursor?: string) =>
    call(
      withUrl(historyRoute, `/api/v1/workouts${cursor ? `?cursor=${cursor}` : ''}`),
      undefined,
      bearer(token),
      'GET',
    ),
  getWorkout: (id: string) => call(withId(getWorkoutRoute, id), undefined, bearer(token), 'GET'),
  deleteWorkout: (id: string) =>
    call(withId(deleteWorkoutRoute, id), undefined, bearer(token), 'DELETE'),
  progress: (exerciseId: string) =>
    call(withId(progressRoute, exerciseId), undefined, bearer(token), 'GET'),
  last: (ids: string) =>
    call(
      withUrl(lastPerformanceRoute, `/api/v1/exercises/last-performance?ids=${ids}`),
      undefined,
      bearer(token),
      'GET',
    ),
  summary: () => call(summaryRoute, undefined, bearer(token), 'GET'),
});

let seq = 0;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A finished workout that started `ago` ms before now and lasted an hour (or until now). */
function workout(
  exercises: LogWorkoutRequest['exercises'],
  { ago = 2 * HOUR, ...rest }: Partial<LogWorkoutRequest> & { ago?: number } = {},
): LogWorkoutRequest {
  const start = Date.now() - ago;
  return {
    clientId: `test_client_${String(++seq).padStart(6, '0')}`,
    name: 'Push',
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(Math.min(start + HOUR, Date.now())).toISOString(),
    exercises,
    ...rest,
  };
}

const bench = (...sets: [number, number][]) => ({
  exerciseId: 'barbell-bench-press',
  sets: sets.map(([weightKg, reps]) => ({ type: 'working' as const, weightKg, reps })),
});

describe('authentication', () => {
  it('rejects every training endpoint without a token', async () => {
    const id = new ObjectId().toHexString();
    const anonymous = [
      call(createPlanRoute, ppl),
      call(listPlansRoute, undefined, {}, 'GET'),
      call(withId(getPlanRoute, id), undefined, {}, 'GET'),
      call(withId(putPlanRoute, id), ppl, {}, 'PUT'),
      call(withId(deletePlanRoute, id), undefined, {}, 'DELETE'),
      call(withId(activateRoute, id), undefined, {}),
      call(logRoute, workout([bench([60, 5])])),
      call(withUrl(historyRoute, '/api/v1/workouts'), undefined, {}, 'GET'),
      call(withId(getWorkoutRoute, id), undefined, {}, 'GET'),
      call(withId(deleteWorkoutRoute, id), undefined, {}, 'DELETE'),
      call(withId(progressRoute, 'deadlift'), undefined, {}, 'GET'),
      call(
        withUrl(lastPerformanceRoute, '/api/v1/exercises/last-performance?ids=deadlift'),
        undefined,
        {},
        'GET',
      ),
      call(summaryRoute, undefined, {}, 'GET'),
    ];
    for (const res of await Promise.all(anonymous)) expect(res.status).toBe(401);
  });
});

describe('workout plans', () => {
  it('creates a plan from a template, making the first one active', async () => {
    const { token, userId } = await lifter();
    const res = await api(token).createPlan(ppl);
    expect(res.status).toBe(201);
    const plan = workoutPlanSchema.parse(await res.json());
    expect(plan).toMatchObject({ name: 'Push Pull Legs', split: 'ppl', isActive: true });
    expect(plan.days.map((d) => d.name)).toEqual(['Push', 'Pull', 'Legs']);

    const stored = await getCollections(db).workoutPlans.findOne({ _id: new ObjectId(plan.id) });
    expect(stored?.userId.toHexString()).toBe(userId);

    // A second plan is saved but not active unless asked.
    const second = workoutPlanSchema.parse(
      await (await api(token).createPlan({ ...ppl, name: 'Other', split: 'custom' })).json(),
    );
    expect(second.isActive).toBe(false);
    const list = workoutPlanListSchema.parse(await (await api(token).listPlans()).json());
    expect(list.plans.map((p) => [p.name, p.isActive])).toEqual([
      ['Push Pull Legs', true],
      ['Other', false],
    ]);
  });

  it('edits, activates and archives plans, keeping one active plan', async () => {
    const { token } = await lifter();
    const a = workoutPlanSchema.parse(await (await api(token).createPlan(ppl)).json());
    const b = workoutPlanSchema.parse(
      await (
        await api(token).createPlan({
          name: 'Upper Lower',
          split: 'upper_lower',
          days: PLAN_TEMPLATES.upper_lower.days,
        })
      ).json(),
    );

    const edited = await api(token).putPlan(a.id, {
      ...ppl,
      name: 'My PPL',
      days: [{ name: 'Push', exercises: [ppl.days[0]?.exercises[0]] }],
    });
    expect(edited.status).toBe(200);
    expect(workoutPlanSchema.parse(await edited.json())).toMatchObject({
      name: 'My PPL',
      isActive: true,
      days: [{ index: 0, name: 'Push' }],
    });

    const activated = workoutPlanSchema.parse(await (await api(token).activate(b.id)).json());
    expect(activated.isActive).toBe(true);
    const active = await getCollections(db).workoutPlans.countDocuments({ status: 'active' });
    expect(active).toBe(1);

    expect((await api(token).deletePlan(b.id)).status).toBe(200);
    expect((await api(token).getPlan(b.id)).status).toBe(404);
    expect((await api(token).deletePlan(b.id)).status).toBe(404);
    // Archived, not deleted.
    expect(await getCollections(db).workoutPlans.countDocuments({ status: 'archived' })).toBe(1);
  });

  it('validates plans on the server', async () => {
    const { token } = await lifter();
    const day = (exercise: Record<string, unknown>) => ({
      ...ppl,
      days: [{ name: 'A', exercises: [exercise] }],
    });
    const valid = { exerciseId: 'deadlift', sets: 3, repMin: 5, repMax: 8, restSec: 120 };
    for (const body of [
      day({ ...valid, exerciseId: 'not-an-exercise' }),
      day({ ...valid, repMin: 10, repMax: 5 }),
      day({ ...valid, sets: 0 }),
      day({ ...valid, restSec: 5000 }),
      { ...ppl, name: '' },
      { ...ppl, split: 'arms_only' },
      { ...ppl, days: [] },
    ]) {
      const res = await api(token).createPlan(body);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect((await errorOf(res)).code).toBe('VALIDATION_ERROR');
    }
    expect(await getCollections(db).workoutPlans.countDocuments()).toBe(0);
  });

  it("never exposes or changes another user's plan", async () => {
    const owner = await lifter('owner@example.com');
    const other = await lifter('other@example.com');
    const plan = workoutPlanSchema.parse(await (await api(owner.token).createPlan(ppl)).json());

    expect((await api(other.token).getPlan(plan.id)).status).toBe(404);
    expect((await api(other.token).putPlan(plan.id, { ...ppl, name: 'Mine' })).status).toBe(404);
    expect((await api(other.token).activate(plan.id)).status).toBe(404);
    expect((await api(other.token).deletePlan(plan.id)).status).toBe(404);
    expect(
      workoutPlanListSchema.parse(await (await api(other.token).listPlans()).json()).plans,
    ).toEqual([]);
    expect((await api(owner.token).getPlan(plan.id)).status).toBe(200);
    expect((await api(owner.token).getPlan('not-an-id')).status).toBe(404);
  });
});

describe('logging workouts', () => {
  it('stores a workout with server-computed volume, 1RM and local date', async () => {
    const { token, userId } = await lifter();
    const body = workout([
      {
        exerciseId: 'barbell-bench-press',
        sets: [
          { type: 'warmup', weightKg: 40, reps: 10 },
          { type: 'working', weightKg: 80, reps: 8 },
          { type: 'working', weightKg: 80, reps: 7 },
        ],
      },
      { exerciseId: 'push-up', sets: [{ type: 'working', weightKg: 0, reps: 20 }] },
    ]);
    // Client-sent totals are ignored: unknown keys are stripped by the schema.
    const res = await api(token).log({ ...body, totalVolumeKg: 999_999, prs: ['fake'] });
    expect(res.status).toBe(201);
    const session = workoutSessionSchema.parse(await res.json());
    expect(session).toMatchObject({
      name: 'Push',
      totalVolumeKg: 80 * 8 + 80 * 7,
      totalSets: 3,
      totalReps: 35,
      durationSec: 3600,
      prs: [],
      localDate: localDateIn('Asia/Kolkata', new Date(body.startedAt)),
    });
    expect(session.exercises[0]).toMatchObject({
      name: 'Barbell Bench Press',
      volumeKg: 1200,
      bestE1rmKg: 101.3, // 80 × (1 + 8/30)
    });

    const stored = await getCollections(db).workoutSessions.findOne({});
    expect(stored?.userId.toHexString()).toBe(userId);
    expect(stored?.totalVolumeKg).toBe(1200);
    const record = await getCollections(db).exerciseRecords.findOne({
      exerciseId: 'barbell-bench-press',
    });
    expect(record?.e1rmKg?.value).toBe(101.3);
    expect(record?.weightKg).toMatchObject({ value: 80, reps: 8 });
  });

  it('makes uploads idempotent: a retry returns the stored workout', async () => {
    const { token } = await lifter();
    const body = workout([bench([60, 5])]);
    const first = await api(token).log(body);
    expect(first.status).toBe(201);
    const retry = await api(token).log(body);
    expect(retry.status).toBe(200);
    expect(workoutSessionSchema.parse(await retry.json()).id).toBe(
      workoutSessionSchema.parse(await first.json()).id,
    );

    // Two simultaneous uploads of the same workout store it once.
    const again = workout([bench([60, 5])]);
    const results = await Promise.all([api(token).log(again), api(token).log(again)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await getCollections(db).workoutSessions.countDocuments()).toBe(2);
  });

  it('rejects impossible or invalid workouts', async () => {
    const { token } = await lifter();
    const now = Date.now();
    const at = (ms: number) => new Date(ms).toISOString();
    const cases: [string, unknown][] = [
      ['ends before it starts', { ...workout([bench([60, 5])]), endedAt: at(now - 3 * HOUR) }],
      ['ends in the future', { ...workout([bench([60, 5])]), endedAt: at(now + HOUR) }],
      ['too long', { ...workout([bench([60, 5])], { ago: 10 * HOUR }), endedAt: at(now) }],
      ['too old', workout([bench([60, 5])], { ago: 40 * DAY })],
      [
        'unknown exercise',
        workout([{ exerciseId: 'flying-kick', sets: [{ type: 'working', weightKg: 0, reps: 1 }] }]),
      ],
      ['zero reps', workout([bench([60, 0])])],
      ['negative load', workout([bench([-10, 5])])],
      ['no exercises', workout([])],
    ];
    for (const [label, body] of cases) {
      const res = await api(token).log(body);
      expect(res.status, label).toBe(400);
      expect((await errorOf(res)).code, label).toBe('VALIDATION_ERROR');
    }
    expect(await getCollections(db).workoutSessions.countDocuments()).toBe(0);
  });

  it("links a workout to the user's own plan only", async () => {
    const owner = await lifter('owner@example.com');
    const other = await lifter('other@example.com');
    const plan = workoutPlanSchema.parse(await (await api(owner.token).createPlan(ppl)).json());

    const foreign = await api(other.token).log(
      workout([bench([60, 5])], { planId: plan.id, planDayIndex: 0 }),
    );
    expect(foreign.status).toBe(404);
    const badDay = await api(owner.token).log(
      workout([bench([60, 5])], { planId: plan.id, planDayIndex: 5 }),
    );
    expect(badDay.status).toBe(400);
    const ok = await api(owner.token).log(
      workout([bench([60, 5])], { planId: plan.id, planDayIndex: 0 }),
    );
    expect(ok.status).toBe(201);
    expect(workoutSessionSchema.parse(await ok.json())).toMatchObject({
      planId: plan.id,
      planDayIndex: 0,
    });
  });
});

describe('personal records', () => {
  it('sets a baseline first, then detects PRs and keeps records current', async () => {
    const { token } = await lifter();
    const first = workoutSessionSchema.parse(
      await (await api(token).log(workout([bench([80, 5])], { ago: 3 * DAY }))).json(),
    );
    expect(first.prs).toEqual([]); // first time: baseline, not a PR

    const second = workoutSessionSchema.parse(
      await (await api(token).log(workout([bench([85, 5]), bench([60, 12])], { ago: DAY }))).json(),
    );
    expect(second.prs.map((p) => [p.type, p.value, p.previous])).toEqual([
      ['e1rm', 99.2, 93.3],
      ['weight', 85, 80],
      ['volume', 85 * 5 + 60 * 12, 400],
    ]);

    // A weaker session is not a PR and does not lower the records.
    const third = workoutSessionSchema.parse(
      await (await api(token).log(workout([bench([70, 5])]))).json(),
    );
    expect(third.prs).toEqual([]);
    const progress = exerciseProgressSchema.parse(
      await (await api(token).progress('barbell-bench-press')).json(),
    );
    expect(progress.records.e1rmKg?.value).toBe(99.2);
    expect(progress.records.weightKg).toMatchObject({ value: 85, reps: 5, sessionId: second.id });
    expect(progress.points.map((p) => p.topWeightKg)).toEqual([80, 85, 70]); // oldest first

    // Deleting the record session rebuilds the records from what remains.
    expect((await api(token).deleteWorkout(second.id)).status).toBe(200);
    const after = exerciseProgressSchema.parse(
      await (await api(token).progress('barbell-bench-press')).json(),
    );
    expect(after.records.weightKg).toMatchObject({ value: 80, sessionId: first.id });
    expect(after.points).toHaveLength(2);
  });

  it('tracks bodyweight exercises by reps', async () => {
    const { token } = await lifter();
    const pullUps = (reps: number) => ({
      exerciseId: 'pull-up',
      sets: [{ type: 'working' as const, weightKg: 0, reps }],
    });
    await api(token).log(workout([pullUps(8)], { ago: DAY }));
    const next = workoutSessionSchema.parse(
      await (await api(token).log(workout([pullUps(10)]))).json(),
    );
    expect(next.prs).toMatchObject([
      { exerciseId: 'pull-up', type: 'reps', value: 10, previous: 8 },
    ]);
    expect(next.totalVolumeKg).toBe(0);
  });
});

describe('history and details', () => {
  it('pages through history newest first', async () => {
    const { token } = await lifter();
    for (let i = 0; i < 22; i += 1)
      expect(
        (await api(token).log(workout([bench([60, 5])], { ago: (i + 1) * HOUR * 3 }))).status,
      ).toBe(201);

    const page1 = workoutHistorySchema.parse(await (await api(token).history()).json());
    expect(page1.sessions).toHaveLength(20);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = workoutHistorySchema.parse(
      await (await api(token).history(page1.nextCursor ?? '')).json(),
    );
    expect(page2.sessions).toHaveLength(2);
    expect(page2.nextCursor).toBeNull();
    const all = [...page1.sessions, ...page2.sessions];
    expect(new Set(all.map((s) => s.id)).size).toBe(22);
    const starts = all.map((s) => s.startedAt);
    expect([...starts].sort().reverse()).toEqual(starts);
    expect(all[0]).toMatchObject({ exerciseNames: ['Barbell Bench Press'], exerciseCount: 1 });
  });

  it("returns workout details to their owner only, and deletes only the owner's", async () => {
    const owner = await lifter('owner@example.com');
    const other = await lifter('other@example.com');
    const session = workoutSessionSchema.parse(
      await (await api(owner.token).log(workout([bench([60, 5])]))).json(),
    );
    expect((await api(other.token).getWorkout(session.id)).status).toBe(404);
    expect((await api(other.token).deleteWorkout(session.id)).status).toBe(404);
    expect(
      workoutHistorySchema.parse(await (await api(other.token).history()).json()).sessions,
    ).toEqual([]);
    const detail = await api(owner.token).getWorkout(session.id);
    expect(workoutSessionSchema.parse(await detail.json()).exercises[0]?.sets).toEqual([
      { type: 'working', weightKg: 60, reps: 5 },
    ]);
    expect((await api(owner.token).history('bad')).status).toBe(400);
  });

  it('returns the last performance of each exercise', async () => {
    const { token } = await lifter();
    await api(token).log(workout([bench([60, 8])], { ago: DAY }));
    await api(token).log(workout([bench([65, 6], [65, 6])]));
    const res = await api(token).last('barbell-bench-press,deadlift');
    const body = lastPerformanceSchema.parse(await res.json());
    expect(body.items).toEqual([
      {
        exerciseId: 'barbell-bench-press',
        localDate: expect.any(String),
        sets: [
          { type: 'working', weightKg: 65, reps: 6 },
          { type: 'working', weightKg: 65, reps: 6 },
        ],
      },
    ]);
    expect((await api(token).last('nope')).status).toBe(400);
    expect((await api(token).progress('nope')).status).toBe(404);
  });
});

describe('training summary', () => {
  it('reports the week, streak, next plan day and recent PRs', async () => {
    const { token } = await lifter();
    const empty = trainingSummarySchema.parse(await (await api(token).summary()).json());
    expect(empty).toMatchObject({
      streakWeeks: 0,
      totals: { sessions: 0 },
      activePlan: null,
      recentSessions: [],
      recentPrs: [],
    });
    expect(empty.week.every((d) => !d.trained)).toBe(true);

    const plan = workoutPlanSchema.parse(await (await api(token).createPlan(ppl)).json());
    const planned = trainingSummarySchema.parse(await (await api(token).summary()).json());
    expect(planned.activePlan).toMatchObject({
      id: plan.id,
      dayCount: 3,
      nextDay: { index: 0, name: 'Push', exerciseCount: 6 },
    });
    expect(planned.activePlan?.nextDay.muscles[0]).toBe('Chest');

    await api(token).log(workout([bench([80, 5])], { ago: 14 * DAY }));
    await api(token).log(workout([bench([80, 5])], { ago: 7 * DAY }));
    await api(token).log(
      workout([bench([90, 5])], { ago: 5 * 60 * 1000, planId: plan.id, planDayIndex: 0 }),
    );

    const summary = trainingSummarySchema.parse(await (await api(token).summary()).json());
    const today = localDateIn('Asia/Kolkata', new Date(Date.now() - 5 * 60 * 1000));
    expect(summary.week.find((d) => d.localDate === today)).toMatchObject({
      trained: true,
      volumeKg: 450,
    });
    expect(summary.thisWeek).toMatchObject({ sessions: 1, volumeKg: 450, sets: 1 });
    expect(summary.streakWeeks).toBe(3);
    expect(summary.totals.sessions).toBe(3);
    expect(summary.activePlan?.nextDay).toMatchObject({ index: 1, name: 'Pull' });
    expect(summary.recentSessions).toHaveLength(3);
    expect(summary.recentPrs).toMatchObject([
      { exerciseId: 'barbell-bench-press', type: 'e1rm', value: 105 },
    ]);
  });
});

describe('rate limits', () => {
  it('limits training writes per user', async () => {
    const { token } = await lifter();
    const missing = new ObjectId().toHexString();
    let last = 0;
    for (let i = 0; i < 121; i += 1) last = (await api(token).deletePlan(missing)).status;
    expect(last).toBe(429);
    expect(effects).toBeDefined();
  });
});
