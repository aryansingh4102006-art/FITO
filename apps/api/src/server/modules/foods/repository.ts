/**
 * Custom foods, favourites and recently logged foods. Custom foods are filtered on `ownerId`,
 * everything else on `userId`, and both always come from the access token: no query here can
 * reach another user's documents.
 */
import type { Db, ObjectId } from 'mongodb';
import {
  getCollections,
  type FoodDoc,
  type FoodFavouriteDoc,
  type FoodLogEntryDoc,
  type FoodRefDoc,
} from '@/server/db/collections';

export function listCustomFoods(db: Db, ownerId: ObjectId, limit: number) {
  return getCollections(db)
    .foods.find({ ownerId })
    .sort({ name: 1, _id: 1 })
    .limit(limit)
    .toArray();
}

export function countCustomFoods(db: Db, ownerId: ObjectId) {
  return getCollections(db).foods.countDocuments({ ownerId });
}

export function findCustomFood(db: Db, ownerId: ObjectId, id: ObjectId) {
  return getCollections(db).foods.findOne({ _id: id, ownerId });
}

export function findCustomFoods(db: Db, ownerId: ObjectId, ids: ObjectId[]) {
  if (ids.length === 0) return Promise.resolve([] as FoodDoc[]);
  return getCollections(db)
    .foods.find({ _id: { $in: ids }, ownerId })
    .toArray();
}

export async function insertCustomFood(db: Db, doc: Omit<FoodDoc, '_id'>): Promise<FoodDoc> {
  const { insertedId } = await getCollections(db).foods.insertOne(doc as FoodDoc);
  return { ...doc, _id: insertedId };
}

export function replaceCustomFood(
  db: Db,
  ownerId: ObjectId,
  id: ObjectId,
  fields: Pick<FoodDoc, 'name' | 'per100g' | 'servings' | 'updatedAt'> & { brand?: string },
) {
  const { brand, ...rest } = fields;
  return getCollections(db).foods.findOneAndUpdate(
    { _id: id, ownerId },
    brand ? { $set: { ...rest, brand } } : { $set: rest, $unset: { brand: '' } },
    { returnDocument: 'after' },
  );
}

export function deleteCustomFood(db: Db, ownerId: ObjectId, id: ObjectId) {
  return getCollections(db).foods.findOneAndDelete({ _id: id, ownerId });
}

// Favourites

export function listFavourites(db: Db, userId: ObjectId, limit: number) {
  return getCollections(db)
    .foodFavourites.find({ userId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .toArray();
}

export function countFavourites(db: Db, userId: ObjectId) {
  return getCollections(db).foodFavourites.countDocuments({ userId });
}

/** Adds a favourite; a repeat is a no-op. */
export async function addFavourite(
  db: Db,
  userId: ObjectId,
  foodRef: FoodRefDoc,
  now: Date,
): Promise<void> {
  await getCollections(db).foodFavourites.updateOne(
    { userId, 'foodRef.source': foodRef.source, 'foodRef.id': foodRef.id },
    { $setOnInsert: { userId, foodRef, createdAt: now } satisfies Omit<FoodFavouriteDoc, '_id'> },
    { upsert: true },
  );
}

export async function removeFavourite(db: Db, userId: ObjectId, foodRef: FoodRefDoc) {
  await getCollections(db).foodFavourites.deleteOne({
    userId,
    'foodRef.source': foodRef.source,
    'foodRef.id': foodRef.id,
  });
}

// Recents: read from the diary itself, so there is nothing extra to keep in sync.

/** The user's newest manual entries that name a food (index `userId_loggedAt_withFood`). */
export function recentFoodEntries(db: Db, userId: ObjectId, limit: number) {
  return getCollections(db)
    .foodLogEntries.find(
      { userId, foodRef: { $exists: true } },
      { projection: { foodRef: 1, portion: 1, meal: 1, loggedAt: 1, grams: 1 } },
    )
    .sort({ loggedAt: -1 })
    .limit(limit)
    .toArray() as Promise<
    Pick<FoodLogEntryDoc, '_id' | 'foodRef' | 'portion' | 'meal' | 'loggedAt' | 'grams'>[]
  >;
}
