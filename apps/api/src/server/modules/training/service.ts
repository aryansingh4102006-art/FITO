/**
 * Workout tracker (ARCHITECTURE.md §4.4): plans, logged workouts, history, records and the
 * training summary.
 *
 * The app records a workout locally (so it survives being offline or the app closing) and uploads
 * the finished session once. The server re-validates it, computes volume, estimated 1RMs and PRs
 * from the sets itself, and keeps each user's exercise records current. A `clientId` chosen by
 * the app makes a retried upload return the stored session instead of creating a second one.
 */
import {
  addLocalDays,
  bestsFromStats,
  detectPrs,
  estimateDayMinutes,
  exerciseStats,
  getExercise,
  isExerciseId,
  localDateIn,
  mondayOf,
  MUSCLE_LABELS,
  NO_BESTS,
  TRAINING_LIMITS,
  type ExerciseBests,
  type ExerciseProgress,
  type LastPerformance,
  type LogWorkoutRequest,
  type MuscleGroup,
  type PrType,
  type SavePlanRequest,
  type TrainingSummary,
  type WorkoutHistory,
  type WorkoutPlan,
  type WorkoutPlanList,
  type WorkoutSession,
  type WorkoutSummaryItem,
} from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import type {
  ExerciseRecordDoc,
  UserDoc,
  WorkoutPlanDoc,
  WorkoutSessionDoc,
  WorkoutSetDoc,
} from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { findUserById } from '@/server/modules/users/repository';
import * as repo from './repository';

const MINUTE = 60;
export const TRAINING_RATE_LIMITS = {
  write: { name: 'training-write:user', limit: 120, windowSeconds: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

/** Allowed clock difference between the phone and the server. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PROGRESS_POINTS = 50;

const SESSION_EXPIRED = 'Your session has ended. Sign in again.';
export const PLAN_NOT_FOUND = 'That plan no longer exists.';
export const WORKOUT_NOT_FOUND = 'That workout is no longer in your history.';

async function activeUser(db: Db, userId: ObjectId): Promise<UserDoc> {
  const user = await findUserById(db, userId);
  if (!user || user.status !== 'active') throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  return user;
}

const timeZoneOf = (user: UserDoc) => user.profile?.timeZone ?? 'UTC';

const write = (db: Db, userId: ObjectId, now: Date) =>
  enforceRateLimit(db, TRAINING_RATE_LIMITS.write, userId.toHexString(), now);

const round = (n: number, decimals = 2) => Math.round(n * 10 ** decimals) / 10 ** decimals;

// Plans ---------------------------------------------------------------------------------------

function toPlanView(doc: WorkoutPlanDoc): WorkoutPlan {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    split: doc.split,
    isActive: doc.status === 'active',
    days: doc.days.map((d, index) => ({ index, name: d.name, exercises: d.exercises })),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

const planContent = (body: SavePlanRequest): Pick<WorkoutPlanDoc, 'name' | 'split' | 'days'> => ({
  name: body.name,
  split: body.split,
  days: body.days.map((d) => ({
    name: d.name,
    exercises: d.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      sets: e.sets,
      repMin: e.repMin,
      repMax: e.repMax,
      restSec: e.restSec,
    })),
  })),
});

async function activate(db: Db, userId: ObjectId, planId: ObjectId, now: Date) {
  try {
    const plan = await repo.activatePlan(db, userId, planId, now);
    if (!plan) throw new AppError('NOT_FOUND', PLAN_NOT_FOUND);
    return plan;
  } catch (error) {
    if (repo.isDuplicateKey(error))
      throw new AppError('CONFLICT', 'Another plan was activated at the same time. Try again.');
    throw error;
  }
}

export async function listPlans(db: Db, userId: ObjectId): Promise<WorkoutPlanList> {
  await activeUser(db, userId);
  return { plans: (await repo.listPlans(db, userId)).map(toPlanView) };
}

export async function getPlan(db: Db, userId: ObjectId, planId: ObjectId): Promise<WorkoutPlan> {
  await activeUser(db, userId);
  const plan = await repo.findPlan(db, userId, planId);
  if (!plan) throw new AppError('NOT_FOUND', PLAN_NOT_FOUND);
  return toPlanView(plan);
}

/** POST /workout-plans. The first plan becomes the active one. */
export async function createPlan(
  db: Db,
  userId: ObjectId,
  body: SavePlanRequest,
  now = new Date(),
): Promise<WorkoutPlan> {
  await activeUser(db, userId);
  await write(db, userId, now);
  if ((await repo.countPlans(db, userId)) >= TRAINING_LIMITS.plansMax)
    throw new AppError(
      'CONFLICT',
      `You can keep up to ${TRAINING_LIMITS.plansMax} plans. Delete one to make room.`,
    );
  const doc: WorkoutPlanDoc = {
    _id: new ObjectId(),
    userId,
    ...planContent(body),
    status: 'saved',
    createdAt: now,
    updatedAt: now,
  };
  await repo.insertPlan(db, doc);
  const makeActive = body.activate ?? !(await repo.findActivePlan(db, userId));
  return toPlanView(makeActive ? await activate(db, userId, doc._id, now) : doc);
}

/** PUT /workout-plans/:id. Replaces the plan's name, split and days. */
export async function updatePlan(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
  body: SavePlanRequest,
  now = new Date(),
): Promise<WorkoutPlan> {
  await activeUser(db, userId);
  await write(db, userId, now);
  const updated = await repo.replacePlanContent(db, userId, planId, planContent(body), now);
  if (!updated) throw new AppError('NOT_FOUND', PLAN_NOT_FOUND);
  return toPlanView(body.activate ? await activate(db, userId, planId, now) : updated);
}

export async function activatePlan(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
  now = new Date(),
): Promise<WorkoutPlan> {
  await activeUser(db, userId);
  await write(db, userId, now);
  return toPlanView(await activate(db, userId, planId, now));
}

/** DELETE /workout-plans/:id. Archives the plan; logged workouts keep their history. */
export async function deletePlan(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
  now = new Date(),
): Promise<void> {
  await activeUser(db, userId);
  await write(db, userId, now);
  if (!(await repo.archivePlan(db, userId, planId, now)))
    throw new AppError('NOT_FOUND', PLAN_NOT_FOUND);
}

// Workouts ------------------------------------------------------------------------------------

function toSessionView(doc: WorkoutSessionDoc): WorkoutSession {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    planId: doc.planId?.toHexString() ?? null,
    planDayIndex: doc.planDayIndex ?? null,
    localDate: doc.localDate,
    startedAt: doc.startedAt.toISOString(),
    endedAt: doc.endedAt.toISOString(),
    durationSec: doc.durationSec,
    notes: doc.notes ?? null,
    exercises: doc.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      name: e.exerciseName,
      sets: e.sets,
      volumeKg: e.volumeKg,
      bestE1rmKg: e.bestE1rmKg ?? null,
    })),
    totalVolumeKg: doc.totalVolumeKg,
    totalSets: doc.totalSets,
    totalReps: doc.totalReps,
    prs: doc.prs,
  };
}

function toSummaryItem(doc: WorkoutSessionDoc): WorkoutSummaryItem {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    localDate: doc.localDate,
    startedAt: doc.startedAt.toISOString(),
    durationSec: doc.durationSec,
    totalVolumeKg: doc.totalVolumeKg,
    totalSets: doc.totalSets,
    exerciseNames: [...new Set(doc.exercises.map((e) => e.exerciseName))].slice(0, 3),
    exerciseCount: new Set(doc.exercises.map((e) => e.exerciseId)).size,
    prCount: doc.prs.length,
  };
}

const bestsOf = (record: ExerciseRecordDoc | undefined): ExerciseBests =>
  record
    ? {
        e1rmKg: record.e1rmKg?.value ?? null,
        weightKg: record.weightKg?.value ?? null,
        reps: record.reps?.value ?? null,
        volumeKg: record.volumeKg?.value ?? null,
      }
    : NO_BESTS;

/** Sets per exercise id, in first-appearance order (an exercise may be logged twice). */
function setsByExercise(exercises: readonly { exerciseId: string; sets: WorkoutSetDoc[] }[]) {
  const byId = new Map<string, WorkoutSetDoc[]>();
  for (const e of exercises) byId.set(e.exerciseId, [...(byId.get(e.exerciseId) ?? []), ...e.sets]);
  return byId;
}

function checkTimes(body: LogWorkoutRequest, now: Date) {
  const startedAt = new Date(body.startedAt);
  const endedAt = new Date(body.endedAt);
  const fail = (message: string) => {
    throw new AppError('VALIDATION_ERROR', message, [{ path: 'startedAt', message }]);
  };
  if (endedAt < startedAt) fail('The workout ends before it starts.');
  if (endedAt.getTime() - startedAt.getTime() > TRAINING_LIMITS.durationMaxSec * 1000)
    fail('A workout can be at most 8 hours long.');
  if (endedAt.getTime() > now.getTime() + CLOCK_SKEW_MS) fail('The workout ends in the future.');
  if (startedAt.getTime() < now.getTime() - TRAINING_LIMITS.backfillDays * DAY_MS)
    fail(`Workouts older than ${TRAINING_LIMITS.backfillDays} days can't be uploaded.`);
  return { startedAt, endedAt };
}

/**
 * POST /workouts: stores a finished workout and updates the user's records.
 * Returns `created: false` (and the stored session) when this clientId was already uploaded.
 */
export async function logWorkout(
  db: Db,
  userId: ObjectId,
  body: LogWorkoutRequest,
  now = new Date(),
): Promise<{ session: WorkoutSession; created: boolean }> {
  const user = await activeUser(db, userId);
  await write(db, userId, now);

  const existing = await repo.findSessionByClientId(db, userId, body.clientId);
  if (existing) return { session: toSessionView(existing), created: false };

  const { startedAt, endedAt } = checkTimes(body, now);

  let planId: ObjectId | undefined;
  if (body.planId != null && body.planDayIndex != null) {
    planId = new ObjectId(body.planId);
    const plan = await repo.findPlan(db, userId, planId, { includeArchived: true });
    if (!plan) throw new AppError('NOT_FOUND', PLAN_NOT_FOUND);
    if (body.planDayIndex >= plan.days.length)
      throw new AppError('VALIDATION_ERROR', 'That plan day no longer exists.', [
        { path: 'planDayIndex', message: 'Unknown plan day.' },
      ]);
  }

  const exercises = body.exercises.map((e) => {
    const sets = e.sets.map((s) => ({ type: s.type, weightKg: round(s.weightKg), reps: s.reps }));
    const stats = exerciseStats(sets);
    return {
      exerciseId: e.exerciseId,
      // Validated against the library by the request schema.
      exerciseName: getExercise(e.exerciseId)?.name ?? e.exerciseId,
      sets,
      volumeKg: stats.volumeKg,
      ...(stats.bestE1rmKg !== null ? { bestE1rmKg: stats.bestE1rmKg } : {}),
      ...(stats.topWeightKg !== null ? { topWeightKg: stats.topWeightKg } : {}),
      topReps: stats.topReps,
      workingSets: stats.workingSets,
    };
  });

  // Bests for this session, per exercise, against the records stored before it.
  const grouped = setsByExercise(exercises);
  const ids = [...grouped.keys()];
  const records = new Map(
    (await repo.findRecords(db, userId, ids)).map((r) => [r.exerciseId, r] as const),
  );
  const sessionBests = new Map(
    ids.map((id) => [id, { stats: exerciseStats(grouped.get(id) ?? []) }] as const),
  );
  const prs: WorkoutSessionDoc['prs'] = [];
  for (const id of ids) {
    const exercise = getExercise(id);
    const stats = sessionBests.get(id)?.stats;
    if (!exercise || !stats) continue;
    for (const pr of detectPrs(bestsOf(records.get(id)), bestsFromStats(stats), exercise.tracking))
      prs.push({ exerciseId: id, exerciseName: exercise.name, ...pr });
  }

  const totals = exercises.reduce(
    (t, e) => ({
      volume: t.volume + e.volumeKg,
      sets: t.sets + e.workingSets,
      reps: t.reps + e.sets.filter((s) => s.type !== 'warmup').reduce((n, s) => n + s.reps, 0),
    }),
    { volume: 0, sets: 0, reps: 0 },
  );

  const doc: WorkoutSessionDoc = {
    _id: new ObjectId(),
    userId,
    clientId: body.clientId,
    name: body.name,
    ...(planId ? { planId, planDayIndex: body.planDayIndex ?? 0 } : {}),
    startedAt,
    endedAt,
    localDate: localDateIn(timeZoneOf(user), startedAt),
    durationSec: Math.round((endedAt.getTime() - startedAt.getTime()) / 1000),
    ...(body.notes ? { notes: body.notes } : {}),
    exercises,
    totalVolumeKg: round(totals.volume, 1),
    totalSets: totals.sets,
    totalReps: totals.reps,
    prs,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await repo.insertSession(db, doc);
  } catch (error) {
    if (!repo.isDuplicateKey(error)) throw error;
    // The same workout was uploaded twice at once: return the one that won.
    const winner = await repo.findSessionByClientId(db, userId, body.clientId);
    if (!winner) throw error;
    return { session: toSessionView(winner), created: false };
  }

  for (const id of ids) {
    const stats = sessionBests.get(id)?.stats;
    if (stats) await repo.raiseRecords(db, userId, id, recordValues(stats, doc), now);
  }
  return { session: toSessionView(doc), created: true };
}

function recordValues(
  stats: ReturnType<typeof exerciseStats>,
  session: Pick<WorkoutSessionDoc, '_id' | 'localDate'>,
) {
  const at = { sessionId: session._id, localDate: session.localDate };
  const bests = bestsFromStats(stats);
  return {
    ...(bests.e1rmKg !== null ? { e1rmKg: { value: bests.e1rmKg, ...at } } : {}),
    ...(bests.weightKg !== null
      ? { weightKg: { value: bests.weightKg, reps: stats.topWeightReps ?? 0, ...at } }
      : {}),
    ...(bests.reps !== null ? { reps: { value: bests.reps, ...at } } : {}),
    ...(bests.volumeKg !== null ? { volumeKg: { value: bests.volumeKg, ...at } } : {}),
  };
}

export async function getWorkout(
  db: Db,
  userId: ObjectId,
  sessionId: ObjectId,
): Promise<WorkoutSession> {
  await activeUser(db, userId);
  const doc = await repo.findSession(db, userId, sessionId);
  if (!doc) throw new AppError('NOT_FOUND', WORKOUT_NOT_FOUND);
  return toSessionView(doc);
}

const encodeCursor = (doc: WorkoutSessionDoc) =>
  `${doc.startedAt.getTime()}_${doc._id.toHexString()}`;

export async function listWorkouts(
  db: Db,
  userId: ObjectId,
  cursor?: string,
): Promise<WorkoutHistory> {
  await activeUser(db, userId);
  const size = TRAINING_LIMITS.historyPageSize;
  let before: { startedAt: Date; id: ObjectId } | undefined;
  if (cursor) {
    const [time, id] = cursor.split('_') as [string, string];
    before = { startedAt: new Date(Number(time)), id: new ObjectId(id) };
  }
  const docs = await repo.listSessions(db, userId, size + 1, before);
  const page = docs.slice(0, size);
  const last = page.at(-1);
  return {
    sessions: page.map(toSummaryItem),
    nextCursor: docs.length > size && last ? encodeCursor(last) : null,
  };
}

/**
 * DELETE /workouts/:id. The affected exercises' records are rebuilt from the workouts that
 * remain, so a deleted workout never leaves a record behind.
 */
export async function deleteWorkout(
  db: Db,
  userId: ObjectId,
  sessionId: ObjectId,
  now = new Date(),
): Promise<void> {
  await activeUser(db, userId);
  await write(db, userId, now);
  const deleted = await repo.deleteSession(db, userId, sessionId);
  if (!deleted) throw new AppError('NOT_FOUND', WORKOUT_NOT_FOUND);
  for (const exerciseId of new Set(deleted.exercises.map((e) => e.exerciseId)))
    await rebuildRecords(db, userId, exerciseId, now);
}

async function rebuildRecords(db: Db, userId: ObjectId, exerciseId: string, now: Date) {
  const sessions = await repo.sessionsWithExercise(db, userId, exerciseId);
  const best: ReturnType<typeof recordValues> = {};
  // Oldest first, so a tie keeps the session that set the record first.
  for (const s of [...sessions].reverse()) {
    const values = recordValues(
      exerciseStats(setsByExercise(s.exercises).get(exerciseId) ?? []),
      s,
    );
    for (const key of ['e1rmKg', 'weightKg', 'reps', 'volumeKg'] as const) {
      const value = values[key];
      const current = best[key];
      if (value && (!current || value.value > current.value)) Object.assign(best, { [key]: value });
    }
  }
  await repo.replaceRecords(db, userId, exerciseId, best, now);
}

// Exercise progress and last performance --------------------------------------------------------

export async function exerciseProgress(
  db: Db,
  userId: ObjectId,
  exerciseId: string,
): Promise<ExerciseProgress> {
  await activeUser(db, userId);
  if (!isExerciseId(exerciseId)) throw new AppError('NOT_FOUND', 'Exercise not found.');
  const [records, sessions] = await Promise.all([
    repo.findRecords(db, userId, [exerciseId]),
    repo.sessionsWithExercise(db, userId, exerciseId, PROGRESS_POINTS),
  ]);
  const r = records[0];
  const view = (v: { value: number; localDate: string; sessionId: ObjectId } | undefined) =>
    v ? { value: v.value, localDate: v.localDate, sessionId: v.sessionId.toHexString() } : null;
  return {
    exerciseId,
    records: {
      e1rmKg: view(r?.e1rmKg),
      weightKg: r?.weightKg
        ? {
            value: r.weightKg.value,
            localDate: r.weightKg.localDate,
            sessionId: r.weightKg.sessionId.toHexString(),
            reps: r.weightKg.reps,
          }
        : null,
      reps: view(r?.reps),
      volumeKg: view(r?.volumeKg),
    },
    points: [...sessions].reverse().map((s) => {
      const stats = exerciseStats(setsByExercise(s.exercises).get(exerciseId) ?? []);
      return {
        sessionId: s._id.toHexString(),
        localDate: s.localDate,
        bestE1rmKg: stats.bestE1rmKg,
        topWeightKg: stats.topWeightKg,
        topReps: stats.topReps,
        volumeKg: stats.volumeKg,
        sets: stats.workingSets,
      };
    }),
  };
}

/** GET /exercises/last-performance?ids=: the sets from the last time each exercise was done. */
export async function lastPerformance(
  db: Db,
  userId: ObjectId,
  exerciseIds: string[],
): Promise<LastPerformance> {
  await activeUser(db, userId);
  const items = await Promise.all(
    exerciseIds.map(async (exerciseId) => {
      const [last] = await repo.sessionsWithExercise(db, userId, exerciseId, 1);
      if (!last) return null;
      return {
        exerciseId,
        localDate: last.localDate,
        sets: setsByExercise(last.exercises).get(exerciseId) ?? [],
      };
    }),
  );
  return { items: items.filter((i) => i !== null) };
}

// Training summary ----------------------------------------------------------------------------

const PR_PRIORITY: PrType[] = ['e1rm', 'weight', 'reps', 'volume'];

function nextPlanDay(plan: WorkoutPlanDoc, lastIndex: number | undefined) {
  const index = lastIndex === undefined || lastIndex >= plan.days.length - 1 ? 0 : lastIndex + 1;
  const day = plan.days[index] ?? plan.days[0];
  if (!day) return null;
  const counts = new Map<MuscleGroup, number>();
  for (const e of day.exercises) {
    const primary = getExercise(e.exerciseId)?.primary;
    if (primary) counts.set(primary, (counts.get(primary) ?? 0) + e.sets);
  }
  return {
    index,
    name: day.name,
    exerciseCount: day.exercises.length,
    estimatedMinutes: estimateDayMinutes(day.exercises),
    muscles: [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([m]) => MUSCLE_LABELS[m]),
  };
}

/** GET /training/summary: the Train dashboard and Home's activity, in the user's time zone. */
export async function trainingSummary(
  db: Db,
  userId: ObjectId,
  now = new Date(),
): Promise<TrainingSummary> {
  const user = await activeUser(db, userId);
  const today = localDateIn(timeZoneOf(user), now);
  const monday = mondayOf(today);
  const sunday = addLocalDays(monday, 6);
  const yearAgo = addLocalDays(monday, -52 * 7);

  const [yearSessions, total, activePlan, recent, prSessions] = await Promise.all([
    repo.findSessionsBetween(db, userId, yearAgo, sunday),
    repo.countSessions(db, userId),
    repo.findActivePlan(db, userId),
    repo.listSessions(db, userId, 3),
    repo.recentSessionsWithPrs(db, userId, 10),
  ]);

  const thisWeek = yearSessions.filter((s) => s.localDate >= monday);
  const week = Array.from({ length: 7 }, (_, i) => {
    const localDate = addLocalDays(monday, i);
    const day = thisWeek.filter((s) => s.localDate === localDate);
    return {
      localDate,
      trained: day.length > 0,
      volumeKg: round(
        day.reduce((t, s) => t + s.totalVolumeKg, 0),
        1,
      ),
    };
  });

  // Streak: consecutive weeks with a workout, counting this week only once it has one.
  const trainedWeeks = new Set(yearSessions.map((s) => mondayOf(s.localDate)));
  let streakWeeks = 0;
  let cursor = trainedWeeks.has(monday) ? monday : addLocalDays(monday, -7);
  while (trainedWeeks.has(cursor)) {
    streakWeeks += 1;
    cursor = addLocalDays(cursor, -7);
  }

  let planSummary: TrainingSummary['activePlan'] = null;
  if (activePlan) {
    const last = await repo.lastPlanSession(db, userId, activePlan._id);
    const nextDay = nextPlanDay(activePlan, last?.planDayIndex);
    if (nextDay)
      planSummary = {
        id: activePlan._id.toHexString(),
        name: activePlan.name,
        dayCount: activePlan.days.length,
        nextDay,
      };
  }

  // Newest PRs, the most telling one per exercise.
  const recentPrs: TrainingSummary['recentPrs'] = [];
  const seen = new Set<string>();
  for (const s of prSessions) {
    const sorted = [...s.prs].sort(
      (a, b) => PR_PRIORITY.indexOf(a.type) - PR_PRIORITY.indexOf(b.type),
    );
    for (const pr of sorted) {
      if (seen.has(pr.exerciseId) || recentPrs.length >= 5) continue;
      seen.add(pr.exerciseId);
      recentPrs.push({ ...pr, localDate: s.localDate, sessionId: s._id.toHexString() });
    }
  }

  return {
    localDate: today,
    week,
    thisWeek: {
      sessions: thisWeek.length,
      volumeKg: round(
        thisWeek.reduce((t, s) => t + s.totalVolumeKg, 0),
        1,
      ),
      sets: thisWeek.reduce((t, s) => t + s.totalSets, 0),
      durationSec: thisWeek.reduce((t, s) => t + s.durationSec, 0),
    },
    streakWeeks,
    totals: { sessions: total },
    activePlan: planSummary,
    recentSessions: recent.map(toSummaryItem),
    recentPrs,
  };
}
