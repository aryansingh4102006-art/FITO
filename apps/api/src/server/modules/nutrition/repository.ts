/**
 * Food scans, diary entries and AI audit records. Every query is keyed on the owner's userId,
 * which always comes from the access token.
 */
import type { Db, ObjectId } from 'mongodb';
import {
  getCollections,
  type AiRequestDoc,
  type FoodLogEntryDoc,
  type FoodScanDoc,
} from '@/server/db/collections';

export async function insertAiRequest(db: Db, doc: Omit<AiRequestDoc, '_id'>): Promise<ObjectId> {
  const { insertedId } = await getCollections(db).aiRequests.insertOne(doc as AiRequestDoc);
  return insertedId;
}

export async function insertFoodScan(db: Db, doc: Omit<FoodScanDoc, '_id'>): Promise<FoodScanDoc> {
  const { insertedId } = await getCollections(db).foodScans.insertOne(doc as FoodScanDoc);
  return { ...doc, _id: insertedId };
}

export function findFoodScan(db: Db, userId: ObjectId, scanId: ObjectId) {
  return getCollections(db).foodScans.findOne({ _id: scanId, userId });
}

/** Claims a draft for confirmation. Only one caller can win, so a meal is never saved twice. */
export async function claimFoodScan(
  db: Db,
  userId: ObjectId,
  scanId: ObjectId,
  now: Date,
): Promise<boolean> {
  const { modifiedCount } = await getCollections(db).foodScans.updateOne(
    { _id: scanId, userId, status: 'ready', expiresAt: { $gt: now } },
    { $set: { status: 'confirmed', confirmedAt: now, updatedAt: now }, $unset: { expiresAt: '' } },
  );
  return modifiedCount === 1;
}

/** Undoes a claim when saving the entries failed, so the user can try again. */
export async function releaseFoodScan(
  db: Db,
  userId: ObjectId,
  scanId: ObjectId,
  expiresAt: Date,
): Promise<void> {
  await getCollections(db).foodScans.updateOne(
    { _id: scanId, userId, status: 'confirmed', confirmedEntryIds: { $exists: false } },
    {
      $set: { status: 'ready', expiresAt, updatedAt: new Date() },
      $unset: { confirmedAt: '' },
    },
  );
}

export async function recordConfirmedEntries(
  db: Db,
  userId: ObjectId,
  scanId: ObjectId,
  entryIds: ObjectId[],
): Promise<void> {
  await getCollections(db).foodScans.updateOne(
    { _id: scanId, userId },
    { $set: { confirmedEntryIds: entryIds, updatedAt: new Date() } },
  );
}

export async function insertFoodEntries(
  db: Db,
  docs: Omit<FoodLogEntryDoc, '_id'>[],
): Promise<ObjectId[]> {
  const { insertedIds } = await getCollections(db).foodLogEntries.insertMany(
    docs as FoodLogEntryDoc[],
  );
  return docs.map((_, i) => insertedIds[i]!);
}

export function findDayEntries(db: Db, userId: ObjectId, localDate: string) {
  return getCollections(db)
    .foodLogEntries.find({ userId, localDate })
    .sort({ loggedAt: 1, _id: 1 })
    .limit(500)
    .toArray();
}

/** Deletes one of the user's entries. Returns it, or null if there is no such entry. */
export function deleteFoodEntry(db: Db, userId: ObjectId, entryId: ObjectId) {
  return getCollections(db).foodLogEntries.findOneAndDelete({ _id: entryId, userId });
}

export function findFoodEntry(db: Db, userId: ObjectId, entryId: ObjectId) {
  return getCollections(db).foodLogEntries.findOne({ _id: entryId, userId });
}

/** Updates one of the user's entries; null if there is no such entry. */
export function updateFoodEntry(
  db: Db,
  userId: ObjectId,
  entryId: ObjectId,
  set: Partial<Pick<FoodLogEntryDoc, 'meal' | 'grams' | 'nutrients' | 'portion' | 'updatedAt'>>,
) {
  return getCollections(db).foodLogEntries.findOneAndUpdate(
    { _id: entryId, userId },
    { $set: set },
    { returnDocument: 'after' },
  );
}
