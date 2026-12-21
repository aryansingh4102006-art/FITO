/**
 * Food database (ARCHITECTURE.md §4.4 "Food database"): the user's custom foods, favourites and
 * recently logged foods, plus `resolveFoods()`, which turns food references from a log request
 * into trusted per-100 g values. Catalogue foods come from the bundled list in @fito/shared;
 * custom foods only ever from the requesting user's own documents.
 */
import {
  catalogueFoodView,
  customFoodView,
  findCatalogueFood,
  FOOD_DB_LIMITS,
  foodRefKey,
  per100gProblems,
  roundNutrients,
  type CustomFood,
  type CustomFoodList,
  type FavouriteList,
  type FoodRef,
  type FoodServing,
  type FoodView,
  type Nutrients,
  type RecentFood,
  type RecentFoods,
} from '@fito/shared';
import type { customFoodRequestSchema } from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import type { z } from 'zod';
import type { FoodDoc, FoodRefDoc, UserDoc } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { findUserById } from '@/server/modules/users/repository';
import * as repo from './repository';

type CustomFoodInput = z.output<typeof customFoodRequestSchema>;

const MINUTE = 60;
export const FOOD_DB_RATE_LIMITS = {
  customWrite: { name: 'custom-food-write:user', limit: 60, windowSeconds: 15 * MINUTE },
  favouriteWrite: { name: 'food-favourite-write:user', limit: 120, windowSeconds: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

export const FOOD_NOT_FOUND = 'This food is no longer available.';
const SESSION_EXPIRED = 'Your session has ended. Sign in again.';

async function activeUser(db: Db, userId: ObjectId): Promise<UserDoc> {
  const user = await findUserById(db, userId);
  if (!user || user.status !== 'active') throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  return user;
}

/** A custom food id from a route or a request; anything malformed is simply "not found". */
export function customFoodId(id: string): ObjectId {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new AppError('NOT_FOUND', FOOD_NOT_FOUND);
  return new ObjectId(id);
}

function toCustomFood(doc: FoodDoc): CustomFood {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    brand: doc.brand ?? null,
    per100g: doc.per100g,
    servings: doc.servings,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toFoodView(doc: FoodDoc): FoodView {
  return customFoodView(toCustomFood(doc));
}

/** Rounds what was typed and re-runs the plausibility checks, whatever the client did. */
function cleanInput(input: CustomFoodInput, now: Date) {
  const per100g: Nutrients = {
    ...roundNutrients(input.per100g),
    // Labels give calories as whole numbers; macros to one decimal.
    kcal: Math.round(input.per100g.kcal),
  };
  const problems = per100gProblems(per100g);
  if (problems.length > 0) {
    throw new AppError(
      'VALIDATION_ERROR',
      problems[0]!.message,
      problems.map((p) => ({ field: `per100g.${p.path.join('.')}`, message: p.message })),
    );
  }
  const servings: FoodServing[] = input.servings.map((s, i) => ({
    id: `s${i + 1}`,
    label: s.label,
    grams: Math.round(s.grams * 10) / 10,
  }));
  const brand = input.brand?.trim() || undefined;
  return { name: input.name, ...(brand ? { brand } : {}), per100g, servings, updatedAt: now };
}

/** GET /foods/custom */
export async function listCustomFoods(db: Db, userId: ObjectId): Promise<CustomFoodList> {
  await activeUser(db, userId);
  const docs = await repo.listCustomFoods(db, userId, FOOD_DB_LIMITS.customFoodsMax);
  return { items: docs.map(toCustomFood) };
}

/** POST /foods/custom */
export async function createCustomFood(
  db: Db,
  userId: ObjectId,
  input: CustomFoodInput,
  now = new Date(),
): Promise<CustomFood> {
  await activeUser(db, userId);
  await enforceRateLimit(db, FOOD_DB_RATE_LIMITS.customWrite, userId.toHexString(), now);
  if ((await repo.countCustomFoods(db, userId)) >= FOOD_DB_LIMITS.customFoodsMax) {
    throw new AppError(
      'CONFLICT',
      `You can keep up to ${FOOD_DB_LIMITS.customFoodsMax} foods. Delete some you no longer use.`,
    );
  }
  const doc = await repo.insertCustomFood(db, {
    ownerId: userId,
    source: 'user',
    ...cleanInput(input, now),
    createdAt: now,
  });
  return toCustomFood(doc);
}

/** PUT /foods/custom/:id. Entries already logged keep the values they were logged with. */
export async function updateCustomFood(
  db: Db,
  userId: ObjectId,
  id: ObjectId,
  input: CustomFoodInput,
  now = new Date(),
): Promise<CustomFood> {
  await activeUser(db, userId);
  await enforceRateLimit(db, FOOD_DB_RATE_LIMITS.customWrite, userId.toHexString(), now);
  const updated = await repo.replaceCustomFood(db, userId, id, cleanInput(input, now));
  if (!updated) throw new AppError('NOT_FOUND', FOOD_NOT_FOUND);
  return toCustomFood(updated);
}

/** DELETE /foods/custom/:id. Removes it from favourites; diary entries keep their snapshot. */
export async function deleteCustomFood(
  db: Db,
  userId: ObjectId,
  id: ObjectId,
  now = new Date(),
): Promise<void> {
  await activeUser(db, userId);
  await enforceRateLimit(db, FOOD_DB_RATE_LIMITS.customWrite, userId.toHexString(), now);
  const deleted = await repo.deleteCustomFood(db, userId, id);
  if (!deleted) throw new AppError('NOT_FOUND', FOOD_NOT_FOUND);
  await repo.removeFavourite(db, userId, { source: 'custom', id: id.toHexString() });
}

/** A food the server trusts: from the catalogue, or one of this user's own custom foods. */
export interface ResolvedFood {
  ref: FoodRefDoc;
  name: string;
  per100g: Nutrients;
  servings: FoodServing[];
}

/**
 * Looks up every referenced food for `userId`. Missing foods, and custom foods of other users,
 * are reported the same way, so a request cannot tell whether someone else's id exists.
 */
export async function resolveFoods(
  db: Db,
  userId: ObjectId,
  refs: readonly FoodRef[],
): Promise<Map<string, ResolvedFood>> {
  const out = new Map<string, ResolvedFood>();
  const customIds = new Map<string, ObjectId>();
  for (const ref of refs) {
    if (ref.source === 'catalog') {
      const food = findCatalogueFood(ref.id);
      if (!food) throw new AppError('NOT_FOUND', FOOD_NOT_FOUND);
      out.set(foodRefKey(ref), {
        ref,
        name: food.name,
        per100g: food.per100g,
        servings: food.servings,
      });
    } else {
      customIds.set(ref.id, customFoodId(ref.id));
    }
  }
  const docs = await repo.findCustomFoods(db, userId, [...customIds.values()]);
  for (const doc of docs) {
    const ref = { source: 'custom' as const, id: doc._id.toHexString() };
    out.set(foodRefKey(ref), { ref, name: doc.name, per100g: doc.per100g, servings: doc.servings });
  }
  for (const id of customIds.keys()) {
    if (!out.has(`custom:${id}`)) throw new AppError('NOT_FOUND', FOOD_NOT_FOUND);
  }
  return out;
}

/** Food views for a list of references, skipping any that no longer exist. */
async function viewsFor(
  db: Db,
  userId: ObjectId,
  refs: readonly FoodRefDoc[],
): Promise<Map<string, FoodView>> {
  const out = new Map<string, FoodView>();
  const customIds: ObjectId[] = [];
  for (const ref of refs) {
    if (ref.source === 'catalog') {
      const food = findCatalogueFood(ref.id);
      if (food) out.set(foodRefKey(ref), catalogueFoodView(food));
    } else if (/^[a-f0-9]{24}$/.test(ref.id)) {
      customIds.push(new ObjectId(ref.id));
    }
  }
  for (const doc of await repo.findCustomFoods(db, userId, customIds)) {
    out.set(`custom:${doc._id.toHexString()}`, toFoodView(doc));
  }
  return out;
}

/** GET /foods/favourites */
export async function listFavourites(db: Db, userId: ObjectId): Promise<FavouriteList> {
  await activeUser(db, userId);
  const docs = await repo.listFavourites(db, userId, FOOD_DB_LIMITS.favouritesMax);
  const views = await viewsFor(
    db,
    userId,
    docs.map((d) => d.foodRef),
  );
  return {
    items: docs.flatMap((d) => {
      const view = views.get(foodRefKey(d.foodRef));
      return view ? [view] : [];
    }),
  };
}

/** PUT /foods/favourites/:source/:id. Idempotent. */
export async function addFavourite(
  db: Db,
  userId: ObjectId,
  ref: FoodRef,
  now = new Date(),
): Promise<FavouriteList> {
  await activeUser(db, userId);
  await enforceRateLimit(db, FOOD_DB_RATE_LIMITS.favouriteWrite, userId.toHexString(), now);
  // Only foods the user can see can be favourited.
  await resolveFoods(db, userId, [ref]);
  if ((await repo.countFavourites(db, userId)) >= FOOD_DB_LIMITS.favouritesMax) {
    throw new AppError(
      'CONFLICT',
      `You can keep up to ${FOOD_DB_LIMITS.favouritesMax} favourites. Remove some first.`,
    );
  }
  await repo.addFavourite(db, userId, { source: ref.source, id: ref.id }, now);
  return listFavourites(db, userId);
}

/** DELETE /foods/favourites/:source/:id. Idempotent. */
export async function removeFavourite(
  db: Db,
  userId: ObjectId,
  ref: FoodRef,
  now = new Date(),
): Promise<FavouriteList> {
  await activeUser(db, userId);
  await enforceRateLimit(db, FOOD_DB_RATE_LIMITS.favouriteWrite, userId.toHexString(), now);
  await repo.removeFavourite(db, userId, { source: ref.source, id: ref.id });
  return listFavourites(db, userId);
}

/** How many recent entries are scanned to build both lists. */
const RECENT_SCAN = 400;

/** GET /foods/recents: newest distinct foods, and the ones logged most in the last 30 days. */
export async function recentFoods(
  db: Db,
  userId: ObjectId,
  now = new Date(),
): Promise<RecentFoods> {
  await activeUser(db, userId);
  const entries = await repo.recentFoodEntries(db, userId, RECENT_SCAN);
  const sinceTime = now.getTime() - FOOD_DB_LIMITS.frequentDays * 24 * 60 * 60 * 1000;

  type Group = Omit<RecentFood, 'food'> & { ref: FoodRefDoc };
  const groups = new Map<string, Group>();
  for (const e of entries) {
    if (!e.foodRef) continue;
    const key = foodRefKey(e.foodRef);
    let group = groups.get(key);
    if (!group) {
      group = {
        ref: e.foodRef,
        lastPortion: e.portion
          ? { unit: e.portion.unit, amount: e.portion.amount }
          : { unit: 'g', amount: Math.max(1, Math.round(e.grams)) },
        lastMeal: e.meal,
        lastLoggedAt: e.loggedAt.toISOString(),
        count: 0,
      };
      groups.set(key, group);
    }
    if (e.loggedAt.getTime() >= sinceTime) group.count += 1;
  }

  const views = await viewsFor(
    db,
    userId,
    [...groups.values()].map((g) => g.ref),
  );
  const all: RecentFood[] = [];
  for (const [key, group] of groups) {
    const food = views.get(key);
    if (!food) continue;
    // A serving the food no longer has falls back to grams.
    const { unit } = group.lastPortion;
    const lastPortion =
      unit === 'g' || food.servings.some((s) => s.id === unit)
        ? group.lastPortion
        : { unit: 'g', amount: 100 };
    all.push({
      food,
      lastPortion,
      lastMeal: group.lastMeal,
      lastLoggedAt: group.lastLoggedAt,
      count: group.count,
    });
  }
  const frequent = all
    .filter((r) => r.count >= 2)
    .sort((a, b) => b.count - a.count || b.lastLoggedAt.localeCompare(a.lastLoggedAt))
    .slice(0, FOOD_DB_LIMITS.frequentMax);
  return { recent: all.slice(0, FOOD_DB_LIMITS.recentsMax), frequent };
}
