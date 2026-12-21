/**
 * Body weight and nutrition targets for the signed-in user. Every query is keyed on `userId`.
 */
import { localDateIn } from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { getCollections, type NutritionTargetDoc } from '@/server/db/collections';

/** The most recent recorded weight, or null. */
export async function latestWeight(db: Db, userId: ObjectId): Promise<number | null> {
  const doc = await getCollections(db).bodyMeasurements.findOne(
    { userId, weightKg: { $exists: true } },
    { sort: { measuredAt: -1 }, projection: { weightKg: 1 } },
  );
  return doc?.weightKg ?? null;
}

/** Records a weight unless it equals the latest one (re-saving a profile adds no duplicate). */
export async function recordWeight(
  db: Db,
  userId: ObjectId,
  weightKg: number,
  timeZone: string,
  now: Date,
): Promise<void> {
  if ((await latestWeight(db, userId)) === weightKg) return;
  await getCollections(db).bodyMeasurements.insertOne({
    _id: new ObjectId(),
    userId,
    localDate: localDateIn(timeZone, now),
    measuredAt: now,
    weightKg,
    source: 'manual',
    createdAt: now,
    updatedAt: now,
  });
}

/** The active targets: the newest with `effectiveFrom` on or before `today` (YYYY-MM-DD). */
export function findActiveTargets(
  db: Db,
  userId: ObjectId,
  today: string,
): Promise<NutritionTargetDoc | null> {
  return getCollections(db).nutritionTargets.findOne(
    { userId, effectiveFrom: { $lte: today } },
    { sort: { effectiveFrom: -1 } },
  );
}

export type CalculatedTargets = Pick<
  NutritionTargetDoc,
  'kcal' | 'proteinG' | 'carbsG' | 'fatG'
> & { inputs: NonNullable<NutritionTargetDoc['inputs']> };

/** Upserts the targets effective from `effectiveFrom`: one document per user and day. */
export async function saveCalculatedTargets(
  db: Db,
  userId: ObjectId,
  effectiveFrom: string,
  now: Date,
  targets: CalculatedTargets,
): Promise<void> {
  await getCollections(db).nutritionTargets.updateOne(
    { userId, effectiveFrom },
    {
      $set: { ...targets, method: 'calculated', updatedAt: now },
      $setOnInsert: { _id: new ObjectId(), createdAt: now },
    },
    { upsert: true },
  );
}
