/**
 * Body measurements and the weight goal (ARCHITECTURE.md §4.4 "Body").
 *
 * Weight lives in `body_measurements`, the same collection onboarding and profile edits write
 * to, so there is one weight history. Logging is per day: a second entry for a day is merged into
 * the first. When the latest weight changes, today's nutrition targets are recalculated, exactly
 * as a profile edit would.
 */
import {
  BODY_HISTORY_DAYS,
  BODY_SITES,
  MEASUREMENT_LIMITS,
  addLocalDays,
  localDateIn,
  weightGoalProgress,
  type BodyMeasurement,
  type BodyProgress,
  type BodySite,
  type DatedValue,
  type GoalsResponse,
  type LogMeasurementRequest,
  type MeasurementHistory,
  type ReplaceMeasurementRequest,
  type SetGoalsRequest,
} from '@fito/shared';
import { ObjectId, type Db, type Filter, type UpdateFilter } from 'mongodb';
import { getCollections, type BodyMeasurementDoc, type UserDoc } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { latestWeight } from '@/server/modules/me/repository';
import { recalculateTargets } from '@/server/modules/me/service';
import { checkLocalDate } from '@/server/modules/progress/photos';
import { findUserById } from '@/server/modules/users/repository';

export const BODY_LIMITS_RATE = {
  write: { name: 'body-write:user', limit: 120, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

export const MEASUREMENT_NOT_FOUND = 'That entry is no longer in your history.';

async function activeUser(db: Db, userId: ObjectId): Promise<UserDoc> {
  const user = await findUserById(db, userId);
  if (!user || user.status !== 'active')
    throw new AppError('UNAUTHENTICATED', 'Your session has ended. Sign in again.');
  return user;
}

const timeZoneOf = (user: UserDoc) => user.profile?.timeZone ?? 'UTC';
const round = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals;

function toView(doc: BodyMeasurementDoc): BodyMeasurement {
  const c = doc.circumferencesCm ?? {};
  return {
    id: doc._id.toHexString(),
    localDate: doc.localDate,
    measuredAt: doc.measuredAt.toISOString(),
    weightKg: doc.weightKg ?? null,
    bodyFatPct: doc.bodyFatPct ?? null,
    circumferencesCm: {
      chest: c.chest ?? null,
      waist: c.waist ?? null,
      hips: c.hips ?? null,
      arms: c.arms ?? null,
      thighs: c.thighs ?? null,
      calves: c.calves ?? null,
    },
    source: doc.source,
  };
}

/** Field updates for the values in a request, rounded the way they are stored. */
function valueFields(body: ReplaceMeasurementRequest) {
  const set: Record<string, number> = {};
  if (body.weightKg !== undefined) set.weightKg = round(body.weightKg, 2);
  if (body.bodyFatPct !== undefined) set.bodyFatPct = round(body.bodyFatPct, 1);
  for (const site of BODY_SITES) {
    const v = body.circumferencesCm?.[site];
    if (v !== undefined) set[`circumferencesCm.${site}`] = round(v, 1);
  }
  return set;
}

/** Runs a write, then refreshes today's targets if it changed the latest weight. */
async function withTargetRefresh<T>(db: Db, user: UserDoc, now: Date, write: () => Promise<T>) {
  const before = await latestWeight(db, user._id);
  const result = await write();
  if ((await latestWeight(db, user._id)) !== before) await recalculateTargets(db, user, now);
  return result;
}

/** POST /body/measurements: logs values for a day, merged into that day's entry. */
export async function logMeasurement(
  db: Db,
  userId: ObjectId,
  body: LogMeasurementRequest,
  now = new Date(),
): Promise<BodyMeasurement> {
  const user = await activeUser(db, userId);
  await enforceRateLimit(db, BODY_LIMITS_RATE.write, userId.toHexString(), now);
  checkLocalDate(user, body.localDate, MEASUREMENT_LIMITS.backfillDays, now);
  const measurements = getCollections(db).bodyMeasurements;
  const fields = valueFields(body);

  const doc = await withTargetRefresh(db, user, now, async () => {
    const existing = await measurements.findOne(
      { userId, localDate: body.localDate, source: 'manual' },
      { sort: { measuredAt: -1 } },
    );
    if (existing) {
      return measurements.findOneAndUpdate(
        { _id: existing._id, userId },
        { $set: { ...fields, updatedAt: now } },
        { returnDocument: 'after' },
      );
    }
    const today = localDateIn(timeZoneOf(user), now);
    // A past day is placed at midday UTC, so it never counts as newer than today's entries.
    const measuredAt = body.localDate === today ? now : new Date(`${body.localDate}T12:00:00Z`);
    const created: BodyMeasurementDoc = {
      _id: new ObjectId(),
      userId,
      localDate: body.localDate,
      measuredAt,
      source: 'manual',
      createdAt: now,
      updatedAt: now,
    };
    for (const [key, value] of Object.entries(fields)) {
      if (key.startsWith('circumferencesCm.')) {
        created.circumferencesCm ??= {};
        created.circumferencesCm[key.slice('circumferencesCm.'.length) as BodySite] = value;
      } else Object.assign(created, { [key]: value });
    }
    await measurements.insertOne(created);
    return created;
  });
  if (!doc) throw new AppError('NOT_FOUND', MEASUREMENT_NOT_FOUND);
  return toView(doc);
}

/** PUT /body/measurements/:id: replaces an entry's values; omitted values are removed. */
export async function replaceMeasurement(
  db: Db,
  userId: ObjectId,
  measurementId: ObjectId,
  body: ReplaceMeasurementRequest,
  now = new Date(),
): Promise<BodyMeasurement> {
  const user = await activeUser(db, userId);
  await enforceRateLimit(db, BODY_LIMITS_RATE.write, userId.toHexString(), now);
  const update: UpdateFilter<BodyMeasurementDoc> = {
    $set: { ...valueFields(body), updatedAt: now },
  };
  const unset: Record<string, ''> = {};
  if (body.weightKg === undefined) unset.weightKg = '';
  if (body.bodyFatPct === undefined) unset.bodyFatPct = '';
  for (const site of BODY_SITES)
    if (body.circumferencesCm?.[site] === undefined) unset[`circumferencesCm.${site}`] = '';
  if (Object.keys(unset).length > 0) update.$unset = unset;

  const doc = await withTargetRefresh(db, user, now, () =>
    getCollections(db).bodyMeasurements.findOneAndUpdate({ _id: measurementId, userId }, update, {
      returnDocument: 'after',
    }),
  );
  if (!doc) throw new AppError('NOT_FOUND', MEASUREMENT_NOT_FOUND);
  return toView(doc);
}

/** DELETE /body/measurements/:id. */
export async function deleteMeasurement(
  db: Db,
  userId: ObjectId,
  measurementId: ObjectId,
  now = new Date(),
): Promise<void> {
  const user = await activeUser(db, userId);
  await enforceRateLimit(db, BODY_LIMITS_RATE.write, userId.toHexString(), now);
  const deleted = await withTargetRefresh(db, user, now, () =>
    getCollections(db).bodyMeasurements.findOneAndDelete({ _id: measurementId, userId }),
  );
  if (!deleted) throw new AppError('NOT_FOUND', MEASUREMENT_NOT_FOUND);
}

/** GET /body/measurements?cursor=: every entry, newest day first, 30 per page. */
export async function listMeasurements(
  db: Db,
  userId: ObjectId,
  cursor?: string,
): Promise<MeasurementHistory> {
  await activeUser(db, userId);
  const filter: Filter<BodyMeasurementDoc> = { userId };
  if (cursor) {
    const [localDate = '', id = ''] = cursor.split('_');
    filter.$or = [{ localDate: { $lt: localDate } }, { localDate, _id: { $lt: new ObjectId(id) } }];
  }
  const size = MEASUREMENT_LIMITS.historyPageSize;
  const page = await getCollections(db)
    .bodyMeasurements.find(filter)
    .sort({ localDate: -1, _id: -1 })
    .limit(size + 1)
    .toArray();
  const items = page.slice(0, size);
  const last = items.at(-1);
  return {
    items: items.map(toView),
    nextCursor: page.length > size && last ? `${last.localDate}_${last._id.toHexString()}` : null,
  };
}

// Series and goals ------------------------------------------------------------------------------

type Field = 'weightKg' | 'bodyFatPct' | BodySite;

/**
 * One value per day and field, oldest first: the day's latest entry that has that field (a day
 * can hold an onboarding weight and a later tape measurement).
 */
export async function bodySeries(
  db: Db,
  userId: ObjectId,
  from: string,
): Promise<Record<Field, DatedValue[]>> {
  const docs = await getCollections(db)
    .bodyMeasurements.find({ userId, localDate: { $gte: from } })
    .sort({ localDate: 1, measuredAt: 1 })
    .toArray();
  const fields: Field[] = ['weightKg', 'bodyFatPct', ...BODY_SITES];
  const byField = Object.fromEntries(fields.map((f) => [f, new Map<string, number>()])) as Record<
    Field,
    Map<string, number>
  >;
  for (const d of docs) {
    if (d.weightKg !== undefined) byField.weightKg.set(d.localDate, d.weightKg);
    if (d.bodyFatPct !== undefined) byField.bodyFatPct.set(d.localDate, d.bodyFatPct);
    for (const site of BODY_SITES) {
      const v = d.circumferencesCm?.[site];
      if (v !== undefined) byField[site].set(d.localDate, v);
    }
  }
  return Object.fromEntries(
    fields.map((f) => [
      f,
      [...byField[f].entries()].map(([localDate, value]) => ({ localDate, value })),
    ]),
  ) as Record<Field, DatedValue[]>;
}

function goalView(user: UserDoc, weight: DatedValue[]) {
  const goal = user.goals?.weight;
  return goal ? weightGoalProgress(goal, weight) : null;
}

/** GET /progress/body: two years of daily weight, body fat and tape measurements, plus the goal. */
export async function bodyProgress(
  db: Db,
  userId: ObjectId,
  now = new Date(),
): Promise<BodyProgress> {
  const user = await activeUser(db, userId);
  const today = localDateIn(timeZoneOf(user), now);
  const goalStart = user.goals?.weight?.startDate;
  const from = addLocalDays(today, -BODY_HISTORY_DAYS);
  const series = await bodySeries(db, userId, goalStart && goalStart < from ? goalStart : from);
  const recent = (points: DatedValue[]) => points.filter((p) => p.localDate >= from);
  return {
    localDate: today,
    weight: recent(series.weightKg),
    bodyFatPct: recent(series.bodyFatPct),
    measurements: {
      chest: recent(series.chest),
      waist: recent(series.waist),
      hips: recent(series.hips),
      arms: recent(series.arms),
      thighs: recent(series.thighs),
      calves: recent(series.calves),
    },
    goal: goalView(user, series.weightKg),
  };
}

/** GET /progress/goals. */
export async function getGoals(db: Db, userId: ObjectId): Promise<GoalsResponse> {
  return goals(db, await activeUser(db, userId));
}

/** The current goal progress (also used by achievements). */
export async function goals(db: Db, user: UserDoc): Promise<GoalsResponse> {
  const goal = user.goals?.weight;
  if (!goal) return { weight: null };
  const series = await bodySeries(db, user._id, goal.startDate);
  return { weight: goalView(user, series.weightKg) };
}

export const MIN_GOAL_DISTANCE_KG = 0.5;

/** PUT /progress/goals: sets or clears the weight goal, starting from the latest weight. */
export async function setGoals(
  db: Db,
  userId: ObjectId,
  body: SetGoalsRequest,
  now = new Date(),
): Promise<GoalsResponse> {
  await activeUser(db, userId);
  await enforceRateLimit(db, BODY_LIMITS_RATE.write, userId.toHexString(), now);
  const users = getCollections(db).users;
  if (body.weightKg === null) {
    const updated = await users.findOneAndUpdate(
      { _id: userId, status: 'active' },
      { $unset: { 'goals.weight': '' }, $set: { updatedAt: now } },
      { returnDocument: 'after' },
    );
    if (!updated) throw new AppError('UNAUTHENTICATED', 'Your session has ended. Sign in again.');
    return { weight: null };
  }

  const latest = await getCollections(db).bodyMeasurements.findOne(
    { userId, weightKg: { $exists: true } },
    { sort: { measuredAt: -1 }, projection: { weightKg: 1, localDate: 1 } },
  );
  if (latest?.weightKg === undefined)
    throw new AppError('CONFLICT', 'Log your current weight first, so the goal has a start.');
  const targetKg = round(body.weightKg, 1);
  if (Math.abs(targetKg - latest.weightKg) < MIN_GOAL_DISTANCE_KG)
    throw new AppError(
      'VALIDATION_ERROR',
      'Pick a goal at least 0.5 kg away from your current weight.',
    );
  const updated = await users.findOneAndUpdate(
    { _id: userId, status: 'active' },
    {
      $set: {
        'goals.weight': {
          targetKg,
          startKg: latest.weightKg,
          startDate: latest.localDate,
          setAt: now,
        },
        updatedAt: now,
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw new AppError('UNAUTHENTICATED', 'Your session has ended. Sign in again.');
  return goals(db, updated);
}
