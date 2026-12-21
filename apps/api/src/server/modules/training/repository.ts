/**
 * Workout plans, sessions and exercise records. Every query is scoped to `userId`: ownership
 * always comes from the access token, never from the request.
 */
import { MongoServerError, type Db, type Filter, type ObjectId } from 'mongodb';
import {
  getCollections,
  type ExerciseRecordDoc,
  type WorkoutPlanDoc,
  type WorkoutSessionDoc,
} from '@/server/db/collections';

export const isDuplicateKey = (error: unknown) =>
  error instanceof MongoServerError && error.code === 11000;

// Plans ---------------------------------------------------------------------------------------

export async function listPlans(db: Db, userId: ObjectId): Promise<WorkoutPlanDoc[]> {
  return getCollections(db)
    .workoutPlans.find({ userId, status: { $ne: 'archived' } })
    .sort({ status: 1, updatedAt: -1 }) // "active" sorts before "saved"
    .toArray();
}

export async function countPlans(db: Db, userId: ObjectId): Promise<number> {
  return getCollections(db).workoutPlans.countDocuments({ userId, status: { $ne: 'archived' } });
}

export async function findPlan(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
  { includeArchived = false } = {},
): Promise<WorkoutPlanDoc | null> {
  const filter: Filter<WorkoutPlanDoc> = { _id: planId, userId };
  if (!includeArchived) filter.status = { $ne: 'archived' };
  return getCollections(db).workoutPlans.findOne(filter);
}

export async function findActivePlan(db: Db, userId: ObjectId): Promise<WorkoutPlanDoc | null> {
  return getCollections(db).workoutPlans.findOne({ userId, status: 'active' });
}

export async function insertPlan(db: Db, doc: WorkoutPlanDoc): Promise<void> {
  await getCollections(db).workoutPlans.insertOne(doc);
}

export async function replacePlanContent(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
  content: Pick<WorkoutPlanDoc, 'name' | 'split' | 'days'>,
  now: Date,
): Promise<WorkoutPlanDoc | null> {
  return getCollections(db).workoutPlans.findOneAndUpdate(
    { _id: planId, userId, status: { $ne: 'archived' } },
    { $set: { ...content, updatedAt: now } },
    { returnDocument: 'after' },
  );
}

/**
 * Makes `planId` the active plan. The previously active plan is demoted first; the partial
 * unique index guarantees two concurrent activations cannot both leave a plan active.
 */
export async function activatePlan(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
  now: Date,
): Promise<WorkoutPlanDoc | null> {
  const plans = getCollections(db).workoutPlans;
  await plans.updateMany(
    { userId, status: 'active', _id: { $ne: planId } },
    { $set: { status: 'saved', updatedAt: now } },
  );
  return plans.findOneAndUpdate(
    { _id: planId, userId, status: { $ne: 'archived' } },
    { $set: { status: 'active', activatedAt: now, updatedAt: now } },
    { returnDocument: 'after' },
  );
}

export async function archivePlan(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
  now: Date,
): Promise<boolean> {
  const result = await getCollections(db).workoutPlans.updateOne(
    { _id: planId, userId, status: { $ne: 'archived' } },
    { $set: { status: 'archived', updatedAt: now }, $unset: { activatedAt: '' } },
  );
  return result.matchedCount === 1;
}

// Sessions ------------------------------------------------------------------------------------

export async function insertSession(db: Db, doc: WorkoutSessionDoc): Promise<void> {
  await getCollections(db).workoutSessions.insertOne(doc);
}

export async function findSession(
  db: Db,
  userId: ObjectId,
  sessionId: ObjectId,
): Promise<WorkoutSessionDoc | null> {
  return getCollections(db).workoutSessions.findOne({ _id: sessionId, userId });
}

export async function findSessionByClientId(
  db: Db,
  userId: ObjectId,
  clientId: string,
): Promise<WorkoutSessionDoc | null> {
  return getCollections(db).workoutSessions.findOne({ userId, clientId });
}

export async function deleteSession(
  db: Db,
  userId: ObjectId,
  sessionId: ObjectId,
): Promise<WorkoutSessionDoc | null> {
  return getCollections(db).workoutSessions.findOneAndDelete({ _id: sessionId, userId });
}

/** One page of history, newest first. `before` is the last item of the previous page. */
export async function listSessions(
  db: Db,
  userId: ObjectId,
  limit: number,
  before?: { startedAt: Date; id: ObjectId },
): Promise<WorkoutSessionDoc[]> {
  const filter: Filter<WorkoutSessionDoc> = { userId };
  if (before)
    filter.$or = [
      { startedAt: { $lt: before.startedAt } },
      { startedAt: before.startedAt, _id: { $lt: before.id } },
    ];
  return getCollections(db)
    .workoutSessions.find(filter)
    .sort({ startedAt: -1, _id: -1 })
    .limit(limit)
    .toArray();
}

/** Sessions whose local day falls in [from, to] (inclusive), without their sets. */
export async function findSessionsBetween(
  db: Db,
  userId: ObjectId,
  from: string,
  to: string,
): Promise<Pick<WorkoutSessionDoc, 'localDate' | 'totalVolumeKg' | 'totalSets' | 'durationSec'>[]> {
  return getCollections(db)
    .workoutSessions.find(
      { userId, localDate: { $gte: from, $lte: to } },
      { projection: { localDate: 1, totalVolumeKg: 1, totalSets: 1, durationSec: 1 } },
    )
    .toArray();
}

export async function countSessions(db: Db, userId: ObjectId): Promise<number> {
  return getCollections(db).workoutSessions.countDocuments({ userId });
}

/** The newest sessions that used this plan, to work out its next day. */
export async function lastPlanSession(
  db: Db,
  userId: ObjectId,
  planId: ObjectId,
): Promise<Pick<WorkoutSessionDoc, 'planDayIndex'> | null> {
  return getCollections(db).workoutSessions.findOne(
    { userId, planId },
    { sort: { startedAt: -1 }, projection: { planDayIndex: 1 } },
  );
}

export async function recentSessionsWithPrs(
  db: Db,
  userId: ObjectId,
  limit: number,
): Promise<WorkoutSessionDoc[]> {
  return getCollections(db)
    .workoutSessions.find({ userId, 'prs.0': { $exists: true } })
    .sort({ startedAt: -1 })
    .limit(limit)
    .toArray();
}

/** Sessions containing an exercise, newest first. */
export async function sessionsWithExercise(
  db: Db,
  userId: ObjectId,
  exerciseId: string,
  limit?: number,
): Promise<WorkoutSessionDoc[]> {
  const cursor = getCollections(db)
    .workoutSessions.find({ userId, 'exercises.exerciseId': exerciseId })
    .sort({ startedAt: -1 });
  return (limit ? cursor.limit(limit) : cursor).toArray();
}

// Records -------------------------------------------------------------------------------------

export async function findRecords(
  db: Db,
  userId: ObjectId,
  exerciseIds: string[],
): Promise<ExerciseRecordDoc[]> {
  return getCollections(db)
    .exerciseRecords.find({ userId, exerciseId: { $in: exerciseIds } })
    .toArray();
}

type RecordField = 'e1rmKg' | 'weightKg' | 'reps' | 'volumeKg';

/**
 * Raises each given best only if it beats the stored one (or none is stored), so concurrent
 * uploads can never lower a record.
 */
export async function raiseRecords(
  db: Db,
  userId: ObjectId,
  exerciseId: string,
  values: Partial<Record<RecordField, NonNullable<ExerciseRecordDoc[RecordField]>>>,
  now: Date,
): Promise<void> {
  const records = getCollections(db).exerciseRecords;
  try {
    await records.updateOne(
      { userId, exerciseId },
      { $setOnInsert: { userId, exerciseId }, $set: { updatedAt: now } },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKey(error)) throw error; // a concurrent upsert created it first
  }
  for (const [field, value] of Object.entries(values) as [RecordField, { value: number }][]) {
    await records.updateOne(
      {
        userId,
        exerciseId,
        $or: [{ [field]: { $exists: false } }, { [`${field}.value`]: { $lt: value.value } }],
      },
      { $set: { [field]: value, updatedAt: now } },
    );
  }
}

/** Replaces an exercise's records after a deletion (or removes them when nothing is left). */
export async function replaceRecords(
  db: Db,
  userId: ObjectId,
  exerciseId: string,
  values: Partial<Pick<ExerciseRecordDoc, RecordField>>,
  now: Date,
): Promise<void> {
  const records = getCollections(db).exerciseRecords;
  if (Object.keys(values).length === 0) {
    await records.deleteOne({ userId, exerciseId });
    return;
  }
  await records.replaceOne(
    { userId, exerciseId },
    { userId, exerciseId, ...values, updatedAt: now },
    { upsert: true },
  );
}
