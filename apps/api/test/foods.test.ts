import {
  apiErrorBodySchema,
  customFoodListSchema,
  customFoodSchema,
  favouriteListSchema,
  findCatalogueFood,
  foodDaySchema,
  localDateIn,
  recentFoodsSchema,
  scaleNutrients,
  sumNutrients,
  addLocalDays,
  type FoodDay,
  type UpdateMeRequest,
} from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PATCH as patchEntryRoute } from '@/app/api/v1/food-logs/entries/[id]/route';
import { POST as addEntriesRoute } from '@/app/api/v1/food-logs/entries/route';
import { GET as foodDayRoute } from '@/app/api/v1/food-logs/route';
import {
  DELETE as deleteCustomRoute,
  PUT as putCustomRoute,
} from '@/app/api/v1/foods/custom/[id]/route';
import { GET as listCustomRoute, POST as createCustomRoute } from '@/app/api/v1/foods/custom/route';
import {
  DELETE as unfavouriteRoute,
  PUT as favouriteRoute,
} from '@/app/api/v1/foods/favourites/[source]/[id]/route';
import { GET as favouritesRoute } from '@/app/api/v1/foods/favourites/route';
import { GET as recentsRoute } from '@/app/api/v1/foods/recents/route';
import { PATCH as patchMeRoute } from '@/app/api/v1/me/route';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { bearer, call, captureSideEffects, registerUser } from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
const keys = generateAuthKeys();

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
}, 60_000);
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys });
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

async function onboardedUser(email = 'lifter@example.com') {
  const { tokens, user } = await registerUser(email);
  expect((await call(patchMeRoute, ONBOARDING, bearer(tokens.accessToken), 'PATCH')).status).toBe(
    200,
  );
  return { token: tokens.accessToken, userId: user.id };
}

type Routed = (
  req: Request,
  ctx?: { params?: Promise<Record<string, string>> },
) => Promise<Response>;
const withParams = (route: Routed, params: Record<string, string>) => (req: Request) =>
  route(req, { params: Promise.resolve(params) });

const today = () => localDateIn('Asia/Kolkata', new Date());
const roti = { source: 'catalog', id: 'roti' } as const;
const dal = { source: 'catalog', id: 'dal' } as const;

const errorOf = async (res: Response) => apiErrorBodySchema.parse(await res.json()).error;

function addEntries(token: string, body: unknown) {
  return call(addEntriesRoute, body, bearer(token));
}

async function logOk(token: string, body: unknown): Promise<FoodDay> {
  const res = await addEntries(token, body);
  expect(res.status).toBe(201);
  return foodDaySchema.parse(await res.json());
}

const patchEntry = (token: string, id: string, body: unknown) =>
  call(withParams(patchEntryRoute, { id }), body, bearer(token), 'PATCH');

const getDay = (token: string, date: string) =>
  call(
    (req) => foodDayRoute(new Request(`http://localhost/api/v1/food-logs?date=${date}`, req)),
    undefined,
    bearer(token),
    'GET',
  );

const PROTEIN_BAR = {
  name: 'Protein bar',
  brand: 'Acme',
  per100g: { kcal: 380, proteinG: 30, carbsG: 40, fatG: 10, fiberG: 5 },
  servings: [{ label: '1 bar', grams: 60 }],
};

async function createFood(token: string, body: unknown = PROTEIN_BAR) {
  const res = await call(createCustomRoute, body, bearer(token));
  expect(res.status).toBe(201);
  return customFoodSchema.parse(await res.json());
}

const listCustom = async (token: string) =>
  customFoodListSchema.parse(
    await (await call(listCustomRoute, undefined, bearer(token), 'GET')).json(),
  );
const putCustom = (token: string, id: string, body: unknown) =>
  call(withParams(putCustomRoute, { id }), body, bearer(token), 'PUT');
const deleteCustom = (token: string, id: string) =>
  call(withParams(deleteCustomRoute, { id }), undefined, bearer(token), 'DELETE');

const favourite = (token: string, source: string, id: string) =>
  call(withParams(favouriteRoute, { source, id }), undefined, bearer(token), 'PUT');
const unfavourite = (token: string, source: string, id: string) =>
  call(withParams(unfavouriteRoute, { source, id }), undefined, bearer(token), 'DELETE');
const favourites = async (token: string) =>
  favouriteListSchema.parse(
    await (await call(favouritesRoute, undefined, bearer(token), 'GET')).json(),
  );
const recents = async (token: string) =>
  recentFoodsSchema.parse(await (await call(recentsRoute, undefined, bearer(token), 'GET')).json());

describe('POST /food-logs/entries', () => {
  it('logs several catalogue foods with server-computed nutrients', async () => {
    const { token } = await onboardedUser();
    const day = await logOk(token, {
      localDate: today(),
      meal: 'lunch',
      items: [
        // A client total is ignored: the schema strips it and the server computes its own.
        { food: roti, portion: { unit: 'piece', amount: 2 }, nutrients: { kcal: 1 } },
        { food: dal, portion: { unit: 'cup', amount: 1 } },
      ],
    });
    const rotiFood = findCatalogueFood('roti')!;
    const dalFood = findCatalogueFood('dal')!;
    const [first, second] = day.meals.lunch;
    expect(first).toMatchObject({
      name: rotiFood.name,
      grams: 86,
      source: 'manual',
      food: roti,
      portion: { unit: 'piece', amount: 2, label: '2 roti' },
      nutrients: scaleNutrients(rotiFood.per100g, 86),
      confidenceLevel: null,
    });
    expect(second).toMatchObject({ grams: 240, nutrients: scaleNutrients(dalFood.per100g, 240) });
    expect(day.totals).toEqual(sumNutrients([first!.nutrients, second!.nutrients]));

    // The stored documents hold the same server-side values.
    const stored = await getCollections(db).foodLogEntries.find().sort({ loggedAt: 1 }).toArray();
    expect(stored.map((d) => d.nutrients.kcal)).toEqual([
      first!.nutrients.kcal,
      second!.nutrients.kcal,
    ]);
    expect(stored[0]!.per100g).toEqual(rotiFood.per100g);
  });

  it('adds the same food more than once as separate entries', async () => {
    const { token } = await onboardedUser();
    const item = { food: roti, portion: { unit: 'piece', amount: 1 } };
    await logOk(token, { localDate: today(), meal: 'dinner', items: [item, item] });
    const day = await logOk(token, { localDate: today(), meal: 'dinner', items: [item] });
    expect(day.meals.dinner).toHaveLength(3);
    expect(new Set(day.meals.dinner.map((e) => e.id)).size).toBe(3);
    expect(day.totals.kcal).toBe(sumNutrients(day.meals.dinner.map((e) => e.nutrients)).kcal);
  });

  it('rejects invalid quantities, unknown foods and dates', async () => {
    const { token } = await onboardedUser();
    const body = (portion: unknown, food: unknown = roti, localDate = today()) => ({
      localDate,
      meal: 'lunch',
      items: [{ food, portion }],
    });
    for (const portion of [
      { unit: 'g', amount: 0 },
      { unit: 'g', amount: -50 },
      { unit: 'g', amount: 2001 },
      { unit: 'g', amount: 10.5 },
      { unit: 'piece', amount: 0 },
      { unit: 'piece', amount: 0.3 },
      { unit: 'piece', amount: 21 },
      { unit: 'g', amount: '100' },
    ]) {
      expect((await addEntries(token, body(portion))).status, JSON.stringify(portion)).toBe(400);
    }
    // A serving the food does not have, or a total beyond 2 kg.
    let res = await addEntries(token, body({ unit: 'cup', amount: 1 }));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toMatch(/serving/);
    res = await addEntries(
      token,
      body({ unit: 'cup', amount: 20 }, { source: 'catalog', id: 'rice-white' }),
    );
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toMatch(/2000 g/);

    expect(
      (
        await addEntries(
          token,
          body({ unit: 'g', amount: 100 }, { source: 'catalog', id: 'pizza-hut' }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await addEntries(
          token,
          body({ unit: 'g', amount: 100 }, { source: 'catalog', id: '{"$ne":1}' }),
        )
      ).status,
    ).toBe(400);
    expect((await addEntries(token, { localDate: today(), meal: 'lunch', items: [] })).status).toBe(
      400,
    );
    expect(
      (await addEntries(token, { ...body({ unit: 'g', amount: 100 }), meal: 'brunch' })).status,
    ).toBe(400);
    const tooOld = addLocalDays(today(), -31);
    expect((await addEntries(token, body({ unit: 'g', amount: 100 }, roti, tooOld))).status).toBe(
      400,
    );
    expect(await getCollections(db).foodLogEntries.countDocuments()).toBe(0);
  });

  it('requires a signed-in user', async () => {
    const res = await call(addEntriesRoute, {
      localDate: today(),
      meal: 'lunch',
      items: [{ food: roti, portion: { unit: 'g', amount: 50 } }],
    });
    expect(res.status).toBe(401);
    expect((await call(recentsRoute, undefined, {}, 'GET')).status).toBe(401);
    expect((await call(listCustomRoute, undefined, {}, 'GET')).status).toBe(401);
  });
});

describe('PATCH /food-logs/entries/:id', () => {
  it('changes quantity and meal, recomputing on the server', async () => {
    const { token } = await onboardedUser();
    const logged = await logOk(token, {
      localDate: today(),
      meal: 'lunch',
      items: [{ food: roti, portion: { unit: 'piece', amount: 1 } }],
    });
    const id = logged.meals.lunch[0]!.id;
    const per100g = findCatalogueFood('roti')!.per100g;

    let res = await patchEntry(token, id, { portion: { unit: 'piece', amount: 3 } });
    expect(res.status).toBe(200);
    let day = foodDaySchema.parse(await res.json());
    expect(day.meals.lunch[0]).toMatchObject({ grams: 129, portion: { label: '3 roti' } });
    expect(day.meals.lunch[0]!.nutrients).toEqual(scaleNutrients(per100g, 129));

    res = await patchEntry(token, id, { portion: { unit: 'g', amount: 50 }, meal: 'dinner' });
    day = foodDaySchema.parse(await res.json());
    expect(day.meals.lunch).toEqual([]);
    expect(day.meals.dinner[0]).toMatchObject({ grams: 50, portion: { label: '50 g' } });
    expect(day.totals).toEqual(scaleNutrients(per100g, 50));

    expect((await patchEntry(token, id, {})).status).toBe(400);
    expect((await patchEntry(token, id, { portion: { unit: 'g', amount: 0 } })).status).toBe(400);
    expect((await patchEntry(token, id, { portion: { unit: 'cup', amount: 1 } })).status).toBe(400);
    expect((await patchEntry(token, 'nope', { meal: 'lunch' })).status).toBe(404);
  });

  it("cannot read or change another user's entry", async () => {
    const a = await onboardedUser('a@example.com');
    const b = await onboardedUser('b@example.com');
    const day = await logOk(a.token, {
      localDate: today(),
      meal: 'lunch',
      items: [{ food: roti, portion: { unit: 'piece', amount: 1 } }],
    });
    const id = day.meals.lunch[0]!.id;
    expect((await patchEntry(b.token, id, { meal: 'dinner' })).status).toBe(404);
    const still = await getCollections(db).foodLogEntries.findOne({ _id: new ObjectId(id) });
    expect(still?.meal).toBe('lunch');
  });

  it('edits AI scanner entries by grams only, keeping the scan values', async () => {
    const { token, userId } = await onboardedUser();
    const per100g = { kcal: 150, proteinG: 3, carbsG: 28, fatG: 3, fiberG: 0.6 };
    const now = new Date();
    const { insertedId } = await getCollections(db).foodLogEntries.insertOne({
      _id: new ObjectId(),
      userId: new ObjectId(userId),
      localDate: today(),
      loggedAt: now,
      meal: 'lunch',
      name: 'Jeera rice',
      grams: 160,
      nutrients: scaleNutrients(per100g, 160),
      per100g,
      source: 'ai_scan',
      confidence: 0.6,
      createdAt: now,
      updatedAt: now,
    });
    const id = insertedId.toHexString();
    expect((await patchEntry(token, id, { portion: { unit: 'cup', amount: 1 } })).status).toBe(400);
    const day = foodDaySchema.parse(
      await (await patchEntry(token, id, { portion: { unit: 'g', amount: 200 } })).json(),
    );
    expect(day.meals.lunch[0]).toMatchObject({
      grams: 200,
      source: 'ai_scan',
      confidenceLevel: 'medium',
      portion: null,
      food: null,
    });
    expect(day.meals.lunch[0]!.nutrients).toEqual(scaleNutrients(per100g, 200));
  });
});

describe('custom foods', () => {
  it('creates, lists, updates and deletes the owner’s foods', async () => {
    const { token } = await onboardedUser();
    const food = await createFood(token);
    expect(food).toMatchObject({
      name: 'Protein bar',
      brand: 'Acme',
      per100g: PROTEIN_BAR.per100g,
      servings: [{ id: 's1', label: '1 bar', grams: 60 }],
    });
    expect((await listCustom(token)).items.map((f) => f.id)).toEqual([food.id]);

    const res = await putCustom(token, food.id, {
      ...PROTEIN_BAR,
      name: 'Protein bar (choc)',
      brand: null,
      servings: [],
    });
    expect(res.status).toBe(200);
    const updated = customFoodSchema.parse(await res.json());
    expect(updated).toMatchObject({ name: 'Protein bar (choc)', brand: null, servings: [] });

    expect((await deleteCustom(token, food.id)).status).toBe(204);
    expect((await listCustom(token)).items).toEqual([]);
    expect((await deleteCustom(token, food.id)).status).toBe(404);
  });

  it('validates nutrition values on the server', async () => {
    const { token } = await onboardedUser();
    const bad = (per100g: Record<string, unknown>) =>
      call(
        createCustomRoute,
        { ...PROTEIN_BAR, per100g: { ...PROTEIN_BAR.per100g, ...per100g } },
        bearer(token),
      );
    for (const per100g of [
      { kcal: -1 },
      { kcal: 901 },
      { proteinG: 101 },
      { proteinG: 60, carbsG: 50 },
      { kcal: 50 },
      { kcal: 'lots' },
      { fiberG: null },
    ]) {
      expect((await bad(per100g)).status, JSON.stringify(per100g)).toBe(400);
    }
    expect(
      (await call(createCustomRoute, { ...PROTEIN_BAR, name: '' }, bearer(token))).status,
    ).toBe(400);
    expect(
      (
        await call(
          createCustomRoute,
          { ...PROTEIN_BAR, servings: [{ label: 'bar', grams: 0 }] },
          bearer(token),
        )
      ).status,
    ).toBe(400);
    expect(await getCollections(db).foods.countDocuments()).toBe(0);
  });

  it('keeps custom foods private to their owner (IDOR)', async () => {
    const a = await onboardedUser('a@example.com');
    const b = await onboardedUser('b@example.com');
    const food = await createFood(a.token);

    expect((await listCustom(b.token)).items).toEqual([]);
    expect((await putCustom(b.token, food.id, PROTEIN_BAR)).status).toBe(404);
    expect((await deleteCustom(b.token, food.id)).status).toBe(404);
    expect((await favourite(b.token, 'custom', food.id)).status).toBe(404);
    const res = await addEntries(b.token, {
      localDate: today(),
      meal: 'snack',
      items: [{ food: { source: 'custom', id: food.id }, portion: { unit: 's1', amount: 1 } }],
    });
    expect(res.status).toBe(404);
    // Indistinguishable from a food that never existed.
    const missing = await addEntries(b.token, {
      localDate: today(),
      meal: 'snack',
      items: [
        {
          food: { source: 'custom', id: new ObjectId().toHexString() },
          portion: { unit: 'g', amount: 10 },
        },
      ],
    });
    expect(await errorOf(missing)).toEqual(await errorOf(res));

    const stored = await getCollections(db).foods.findOne({ _id: new ObjectId(food.id) });
    expect(stored?.name).toBe('Protein bar');
    expect((await listCustom(a.token)).items).toHaveLength(1);
  });

  it('logs custom foods; later edits and deletion leave history alone', async () => {
    const { token } = await onboardedUser();
    const food = await createFood(token);
    const ref = { source: 'custom', id: food.id };
    const day = await logOk(token, {
      localDate: today(),
      meal: 'snack',
      items: [{ food: ref, portion: { unit: 's1', amount: 1.5 } }],
    });
    const entry = day.meals.snack[0]!;
    expect(entry).toMatchObject({ name: 'Protein bar', grams: 90, portion: { label: '1½ bar' } });
    expect(entry.nutrients).toEqual(scaleNutrients(PROTEIN_BAR.per100g, 90));

    await putCustom(token, food.id, {
      ...PROTEIN_BAR,
      per100g: { ...PROTEIN_BAR.per100g, kcal: 400 },
    });
    expect((await deleteCustom(token, food.id)).status).toBe(204);
    const after = foodDaySchema.parse(await (await getDay(token, today())).json());
    expect(after.meals.snack[0]!.nutrients).toEqual(entry.nutrients);

    // The deleted food's servings are gone, but grams still work from the logged values.
    expect((await patchEntry(token, entry.id, { portion: { unit: 's1', amount: 1 } })).status).toBe(
      400,
    );
    const edited = foodDaySchema.parse(
      await (await patchEntry(token, entry.id, { portion: { unit: 'g', amount: 30 } })).json(),
    );
    expect(edited.meals.snack[0]!.nutrients).toEqual(scaleNutrients(PROTEIN_BAR.per100g, 30));
  });
});

describe('favourites', () => {
  it('adds, lists and removes favourites idempotently', async () => {
    const { token } = await onboardedUser();
    const food = await createFood(token);
    expect((await favourite(token, 'catalog', 'roti')).status).toBe(200);
    expect((await favourite(token, 'catalog', 'roti')).status).toBe(200);
    await favourite(token, 'custom', food.id);
    let list = await favourites(token);
    expect(list.items.map((f) => f.ref)).toEqual([
      { source: 'custom', id: food.id },
      { source: 'catalog', id: 'roti' },
    ]);
    expect(list.items[1]).toMatchObject({
      name: findCatalogueFood('roti')!.name,
      category: 'breads',
    });

    list = favouriteListSchema.parse(await (await unfavourite(token, 'catalog', 'roti')).json());
    expect(list.items).toHaveLength(1);
    expect((await unfavourite(token, 'catalog', 'roti')).status).toBe(200);

    // Deleting a custom food removes it from favourites.
    await deleteCustom(token, food.id);
    expect((await favourites(token)).items).toEqual([]);
    expect(await getCollections(db).foodFavourites.countDocuments()).toBe(0);
  });

  it('rejects unknown foods and keeps lists per user', async () => {
    const a = await onboardedUser('a@example.com');
    const b = await onboardedUser('b@example.com');
    expect((await favourite(a.token, 'catalog', 'not-a-food')).status).toBe(404);
    expect((await favourite(a.token, 'custom', 'roti')).status).toBe(400);
    expect((await favourite(a.token, 'other', 'roti')).status).toBe(400);
    await favourite(a.token, 'catalog', 'dal');
    expect((await favourites(b.token)).items).toEqual([]);
    // B removing "their" favourite does not touch A's.
    await unfavourite(b.token, 'catalog', 'dal');
    expect((await favourites(a.token)).items).toHaveLength(1);
  });
});

describe('GET /foods/recents', () => {
  it('lists distinct recent foods with their last portion, and frequent ones', async () => {
    const a = await onboardedUser('a@example.com');
    const b = await onboardedUser('b@example.com');
    const date = today();
    const log = (food: unknown, portion: unknown, meal = 'lunch') =>
      logOk(a.token, { localDate: date, meal, items: [{ food, portion }] });
    await log(roti, { unit: 'piece', amount: 2 });
    await log(dal, { unit: 'cup', amount: 1 });
    await log(roti, { unit: 'piece', amount: 3 }, 'dinner');

    const result = await recents(a.token);
    expect(result.recent.map((r) => r.food.ref.id)).toEqual(['roti', 'dal']);
    expect(result.recent[0]).toMatchObject({
      lastPortion: { unit: 'piece', amount: 3 },
      lastMeal: 'dinner',
      count: 2,
    });
    expect(result.frequent.map((r) => r.food.ref.id)).toEqual(['roti']);
    expect(await recents(b.token)).toEqual({ recent: [], frequent: [] });
  });

  it('skips custom foods that were deleted and ignores AI scan entries', async () => {
    const { token, userId } = await onboardedUser();
    const food = await createFood(token);
    await logOk(token, {
      localDate: today(),
      meal: 'snack',
      items: [{ food: { source: 'custom', id: food.id }, portion: { unit: 'g', amount: 40 } }],
    });
    const now = new Date();
    await getCollections(db).foodLogEntries.insertOne({
      _id: new ObjectId(),
      userId: new ObjectId(userId),
      localDate: today(),
      loggedAt: now,
      meal: 'lunch',
      name: 'Scanned thali',
      grams: 300,
      nutrients: { kcal: 400, proteinG: 10, carbsG: 50, fatG: 15, fiberG: 5 },
      source: 'ai_scan',
      createdAt: now,
      updatedAt: now,
    });
    expect((await recents(token)).recent.map((r) => r.food.ref.id)).toEqual([food.id]);
    await deleteCustom(token, food.id);
    expect((await recents(token)).recent).toEqual([]);
  });
});
