import {
  apiErrorBodySchema,
  foodDaySchema,
  foodScanResponseSchema,
  localDateIn,
  meResponseSchema,
  scaleNutrients,
  type UpdateMeRequest,
} from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DELETE as deleteEntryRoute } from '@/app/api/v1/food-logs/entries/[id]/route';
import { GET as foodDayRoute } from '@/app/api/v1/food-logs/route';
import { PUT as consentsRoute } from '@/app/api/v1/me/consents/route';
import { PATCH as patchMeRoute } from '@/app/api/v1/me/route';
import { POST as confirmRoute } from '@/app/api/v1/scans/food/[id]/confirm/route';
import { POST as scanRoute } from '@/app/api/v1/scans/food/route';
import {
  AiCallError,
  setAiClient,
  type AiClient,
  type StructuredRequest,
} from '@/server/ai/gemini';
import { FOOD_SCAN_PROMPT_VERSION } from '@/server/ai/prompts/food-scan';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { AI_FOOD_CONSENT_REQUIRED, SCAN_NOT_CONFIGURED } from '@/server/modules/nutrition/service';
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
  setAiClient(undefined);
  await mongo.stop();
  await useServerEnv({});
});
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
  effects = captureSideEffects();
  setAiClient(undefined);
});

/** A tiny valid JPEG header followed by padding: enough for type sniffing. */
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]).toString(
  'base64',
);
const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(300, 1),
]).toString('base64');
const photo = (data = JPEG, mimeType = 'image/jpeg') => ({ image: { mimeType, data } });

/** A thali as Gemini might describe it. */
const THALI = {
  foodDetected: true,
  items: [
    {
      name: 'Dal tadka',
      portion: '1 katori',
      grams: 150,
      per100g: { kcal: 116, proteinG: 6.8, carbsG: 15.5, fatG: 3.2, fiberG: 3.6 },
      confidence: 0.82,
      uncertainty: 'Ghee quantity is hard to see',
    },
    {
      name: 'Jeera rice',
      portion: '1 cup',
      grams: 160,
      per100g: { kcal: 150, proteinG: 3, carbsG: 28, fatG: 3, fiberG: 0.6 },
      confidence: 0.6,
      uncertainty: null,
    },
    {
      name: 'Phulka roti',
      portion: '2 rotis',
      grams: 70,
      per100g: { kcal: 264, proteinG: 9, carbsG: 50, fatG: 3, fiberG: 9 },
      confidence: 0.9,
      uncertainty: null,
    },
  ],
  notes: 'Portions estimated from a standard steel thali.',
};

interface FakeAi extends AiClient {
  calls: StructuredRequest[];
}

/** Answers (or failures) in order; the last one repeats. */
function fakeAi(...answers: (unknown | AiCallError)[]): FakeAi {
  const calls: StructuredRequest[] = [];
  return {
    calls,
    async generateStructured(request) {
      calls.push(request);
      const next = answers.length > 1 ? answers.shift() : answers[0];
      if (next instanceof AiCallError) throw next;
      return { value: structuredClone(next), usage: { inputTokens: 1200, outputTokens: 300 } };
    },
  };
}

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

async function onboardedUser(email = 'lifter@example.com', consentToAi = true) {
  const { tokens, user } = await registerUser(email);
  expect((await call(patchMeRoute, ONBOARDING, bearer(tokens.accessToken), 'PATCH')).status).toBe(
    200,
  );
  if (consentToAi) await setConsent(tokens.accessToken, true);
  return { token: tokens.accessToken, userId: user.id };
}

async function setConsent(token: string, aiFoodPhotos: boolean) {
  const res = await call(consentsRoute, { aiFoodPhotos }, bearer(token), 'PUT');
  expect(res.status).toBe(200);
  return meResponseSchema.parse(await res.json());
}

const scan = (token: string, body: unknown = photo()) => call(scanRoute, body, bearer(token));

async function scanOk(token: string) {
  const res = await scan(token);
  expect(res.status).toBe(201);
  return foodScanResponseSchema.parse(await res.json());
}

function withParams(
  route: (req: Request, ctx?: { params?: Promise<Record<string, string>> }) => Promise<Response>,
  id: string,
) {
  return (req: Request) => route(req, { params: Promise.resolve({ id }) });
}

const today = () => localDateIn('Asia/Kolkata', new Date());

function confirm(token: string, scanId: string, body: unknown) {
  return call(withParams(confirmRoute, scanId), body, bearer(token));
}

const getDay = (token: string, date: string) =>
  call(
    (req) => foodDayRoute(new Request(`http://localhost/api/v1/food-logs?date=${date}`, req)),
    undefined,
    bearer(token),
    'GET',
  );

async function errorOf(res: Response) {
  return apiErrorBodySchema.parse(await res.json()).error;
}

describe('POST /scans/food: recognition', () => {
  it('recognises the foods, scales nutrients per portion, and totals the meal', async () => {
    const ai = fakeAi(THALI);
    setAiClient(ai);
    const { token } = await onboardedUser();
    const result = await scanOk(token);

    expect(result.foodDetected).toBe(true);
    expect(result.items.map((i) => i.name)).toEqual(['Dal tadka', 'Jeera rice', 'Phulka roti']);
    const dal = result.items[0]!;
    expect(dal).toMatchObject({
      id: '0',
      portion: '1 katori',
      grams: 150,
      confidenceLevel: 'high',
    });
    expect(dal.uncertainty).toBe('Ghee quantity is hard to see');
    expect(dal.nutrients).toEqual(scaleNutrients(dal.per100g, 150));
    expect(result.items[1]!.confidenceLevel).toBe('medium');
    expect(result.overallConfidence).toBe('medium');
    expect(result.totals.kcal).toBe(result.items.reduce((sum, i) => sum + i.nutrients.kcal, 0));
    expect(result.notes).toBe('Portions estimated from a standard steel thali.');

    // The photo went to the model as an image, with the versioned food-scan prompt and schema.
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]!.image).toEqual({ mimeType: 'image/jpeg', data: JPEG });
    expect(ai.calls[0]!.systemInstruction).toMatch(/Indian cuisine/);
    expect(ai.calls[0]!.schema).toHaveProperty('properties.items');
  });

  it('never stores the photo, and audits the call with metadata only', async () => {
    setAiClient(fakeAi(THALI));
    const { token, userId } = await onboardedUser();
    const result = await scanOk(token);

    const stored = await getCollections(db).foodScans.findOne({ _id: new ObjectId(result.id) });
    const storedText = JSON.stringify(stored);
    expect(storedText).not.toContain(JPEG.slice(0, 40));
    expect(Object.keys(stored ?? {})).not.toEqual(expect.arrayContaining(['image', 'photo']));
    expect(stored?.expiresAt).toBeInstanceOf(Date);

    const audit = await getCollections(db).aiRequests.find({}).toArray();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      userId: new ObjectId(userId),
      feature: 'food_scan',
      promptVersion: FOOD_SCAN_PROMPT_VERSION,
      status: 'success',
      attempts: 1,
      inputTokens: 1200,
    });
    const auditText = JSON.stringify(audit);
    expect(auditText).not.toContain('Dal tadka');
    expect(auditText).not.toContain(JPEG.slice(0, 40));

    // Logs carry counts, not food names or the image.
    const logText = JSON.stringify(effects.logs);
    expect(logText).not.toContain('Dal tadka');
    expect(logText).not.toContain(JPEG.slice(0, 40));
    expect(effects.logs.some((l) => l.msg === 'food scanned' && l.itemCount === 3)).toBe(true);
  });

  it('reports a photo without food instead of inventing items', async () => {
    setAiClient(fakeAi({ foodDetected: false, items: [], notes: 'This looks like a laptop.' }));
    const { token } = await onboardedUser();
    const result = await scanOk(token);
    expect(result).toMatchObject({ foodDetected: false, items: [], overallConfidence: null });
    expect(result.notes).toBe('This looks like a laptop.');
  });

  it('repairs physically impossible numbers and lowers the confidence', async () => {
    setAiClient(
      fakeAi({
        foodDetected: true,
        items: [
          {
            name: '  Paneer   butter masala  ',
            portion: '1 bowl',
            grams: 9000,
            // 140 g of macros per 100 g, and kcal that disagrees with them.
            per100g: { kcal: 40, proteinG: 40, carbsG: 50, fatG: 50, fiberG: 80 },
            confidence: 0.9,
            uncertainty: null,
          },
        ],
        notes: null,
      }),
    );
    const { token } = await onboardedUser();
    const [item] = (await scanOk(token)).items;
    expect(item!.name).toBe('Paneer butter masala');
    expect(item!.grams).toBe(2000);
    const p = item!.per100g;
    expect(p.proteinG + p.carbsG + p.fatG).toBeLessThanOrEqual(100.2);
    expect(p.fiberG).toBeLessThanOrEqual(p.carbsG);
    const implied = 4 * p.proteinG + 4 * (p.carbsG - p.fiberG) + 9 * p.fatG + 2 * p.fiberG;
    expect(Math.abs(p.kcal - implied)).toBeLessThan(3);
    expect(item!.confidence).toBeLessThan(0.9);
  });

  it('retries once when the answer does not match the schema', async () => {
    const ai = fakeAi({ items: 'not a list' }, THALI);
    setAiClient(ai);
    const { token } = await onboardedUser();
    expect((await scanOk(token)).items).toHaveLength(3);
    expect(ai.calls).toHaveLength(2);
    const [audit] = await getCollections(db).aiRequests.find({}).toArray();
    expect(audit).toMatchObject({ status: 'success', attempts: 2 });
  });
});

describe('POST /scans/food: errors', () => {
  it('says plainly when the AI is not configured, with no sample result', async () => {
    setAiClient(null);
    const { token } = await onboardedUser();
    const res = await scan(token);
    expect(res.status).toBe(503);
    expect(await errorOf(res)).toMatchObject({
      code: 'AI_UNAVAILABLE',
      message: SCAN_NOT_CONFIGURED,
    });
    expect(await getCollections(db).foodScans.countDocuments()).toBe(0);
  });

  it('requires the AI food-photo consent, and stops again once it is withdrawn', async () => {
    const ai = fakeAi(THALI);
    setAiClient(ai);
    const { token } = await onboardedUser('lifter@example.com', false);
    let res = await scan(token);
    expect(res.status).toBe(403);
    expect(await errorOf(res)).toMatchObject({
      code: 'FORBIDDEN',
      message: AI_FOOD_CONSENT_REQUIRED,
    });

    const me = await setConsent(token, true);
    expect(me.consents.aiFoodPhotos?.policyVersion).toBe('2026-12');
    expect((await scan(token)).status).toBe(201);

    const withdrawn = await setConsent(token, false);
    expect(withdrawn.consents.aiFoodPhotos).toBeNull();
    res = await scan(token);
    expect(res.status).toBe(403);
    expect(ai.calls).toHaveLength(1); // the refused scans never reached the model
  });

  it('requires a signed-in user', async () => {
    setAiClient(fakeAi(THALI));
    const res = await call(scanRoute, photo());
    expect(res.status).toBe(401);
  });

  it('validates the upload: type, contents and size', async () => {
    const ai = fakeAi(THALI);
    setAiClient(ai);
    const { token } = await onboardedUser();

    // Declared JPEG, but the bytes are a PNG.
    let res = await scan(token, photo(PNG_BYTES, 'image/jpeg'));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toMatch(/does not match/);

    // Not an image at all.
    res = await scan(token, photo(Buffer.alloc(300, 65).toString('base64')));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toMatch(/JPEG, PNG or WebP/);

    // A type that is not allowed.
    res = await scan(token, photo(JPEG, 'image/gif'));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'body.image.mimeType' })]),
    );

    // Not base64.
    res = await scan(token, photo('%'.repeat(200)));
    expect(res.status).toBe(400);

    // Larger than the body limit.
    res = await scan(token, photo('A'.repeat(2_100_000)));
    expect(res.status).toBe(413);

    expect(ai.calls).toHaveLength(0);
  });

  it.each([
    ['timeout', 503, 'AI_UNAVAILABLE', /took too long/],
    ['rate_limited', 503, 'AI_UNAVAILABLE', /busy/],
    ['rejected', 400, 'VALIDATION_ERROR', /clearer photo/],
    ['unauthorized', 503, 'AI_UNAVAILABLE', /temporarily unavailable/],
  ] as const)('maps an AI %s failure to %i %s', async (failure, status, code, message) => {
    const ai = fakeAi(new AiCallError(failure, 'test'));
    setAiClient(ai);
    const { token } = await onboardedUser();
    const res = await scan(token);
    expect(res.status).toBe(status);
    const error = await errorOf(res);
    expect(error.code).toBe(code);
    expect(error.message).toMatch(message);
    expect(ai.calls).toHaveLength(1); // not retried
    const [audit] = await getCollections(db).aiRequests.find({}).toArray();
    expect(audit).toMatchObject({ status: 'error', errorCode: failure });
  });

  it('gives up after a second invalid answer and records the validation failure', async () => {
    const ai = fakeAi({ nonsense: true });
    setAiClient(ai);
    const { token } = await onboardedUser();
    const res = await scan(token);
    expect(res.status).toBe(503);
    expect(ai.calls).toHaveLength(2);
    const [audit] = await getCollections(db).aiRequests.find({}).toArray();
    expect(audit).toMatchObject({ status: 'validation_failed', attempts: 2, errorCode: 'schema' });
    expect(await getCollections(db).foodScans.countDocuments()).toBe(0);
  });

  it('limits scans per user', async () => {
    setAiClient(fakeAi(THALI));
    const { token } = await onboardedUser();
    for (let i = 0; i < 10; i += 1) expect((await scan(token)).status).toBe(201);
    const res = await scan(token);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
  });
});

describe('POST /scans/food/:id/confirm', () => {
  it('saves the reviewed items with server-computed nutrients and updates the day', async () => {
    setAiClient(fakeAi(THALI));
    const { token } = await onboardedUser();
    const result = await scanOk(token);
    const date = today();

    const res = await confirm(token, result.id, {
      meal: 'lunch',
      localDate: date,
      items: [
        // Renamed and resized; the client's nutrient numbers are ignored (stripped).
        { itemId: '0', name: 'Moong dal', grams: 200, nutrients: { kcal: 1 } },
        { itemId: '2', name: 'Phulka roti', grams: 70 },
      ],
    });
    expect(res.status).toBe(201);
    const day = foodDaySchema.parse(await res.json());
    expect(day.date).toBe(date);
    expect(day.meals.lunch.map((e) => [e.name, e.grams])).toEqual([
      ['Moong dal', 200],
      ['Phulka roti', 70],
    ]);
    const dal = day.meals.lunch[0]!;
    expect(dal.nutrients).toEqual(scaleNutrients(result.items[0]!.per100g, 200));
    expect(dal).toMatchObject({ source: 'ai_scan', confidenceLevel: 'high' });
    expect(day.totals.kcal).toBe(day.meals.lunch.reduce((sum, e) => sum + e.nutrients.kcal, 0));
    expect(day.meals.breakfast).toEqual([]);

    // The scan is kept as confirmed (no expiry) and links to its entries.
    const stored = await getCollections(db).foodScans.findOne({ _id: new ObjectId(result.id) });
    expect(stored).toMatchObject({ status: 'confirmed' });
    expect(stored?.expiresAt).toBeUndefined();
    expect(stored?.confirmedEntryIds).toHaveLength(2);

    // The day reads back the same.
    const again = foodDaySchema.parse(await (await getDay(token, date)).json());
    expect(again).toEqual(day);
  });

  it('saves a meal once, even when confirmed twice at the same time', async () => {
    setAiClient(fakeAi(THALI));
    const { token } = await onboardedUser();
    const { id } = await scanOk(token);
    const body = {
      meal: 'dinner',
      localDate: today(),
      items: [{ itemId: '1', name: 'Rice', grams: 100 }],
    };
    const results = await Promise.all([confirm(token, id, body), confirm(token, id, body)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await getCollections(db).foodLogEntries.countDocuments()).toBe(1);
  });

  it("cannot confirm another user's scan", async () => {
    setAiClient(fakeAi(THALI));
    const a = await onboardedUser('a@example.com');
    const b = await onboardedUser('b@example.com');
    const { id } = await scanOk(a.token);
    const res = await confirm(b.token, id, {
      meal: 'lunch',
      localDate: today(),
      items: [{ itemId: '0', name: 'Dal', grams: 100 }],
    });
    expect(res.status).toBe(404);
    expect(await getCollections(db).foodLogEntries.countDocuments()).toBe(0);
  });

  it('validates items, dates and expired drafts', async () => {
    setAiClient(fakeAi(THALI));
    const { token } = await onboardedUser();
    const { id } = await scanOk(token);
    const item = { itemId: '0', name: 'Dal', grams: 100 };

    let res = await confirm(token, id, {
      meal: 'lunch',
      localDate: today(),
      items: [{ ...item, itemId: '9' }],
    });
    expect(res.status).toBe(400);
    res = await confirm(token, id, { meal: 'lunch', localDate: today(), items: [] });
    expect(res.status).toBe(400);
    res = await confirm(token, id, {
      meal: 'lunch',
      localDate: today(),
      items: [{ ...item, grams: 0 }],
    });
    expect(res.status).toBe(400);
    res = await confirm(token, id, { meal: 'brunch', localDate: today(), items: [item] });
    expect(res.status).toBe(400);
    res = await confirm(token, id, { meal: 'lunch', localDate: '2020-01-01', items: [item] });
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toMatch(/30 days/);
    res = await confirm(token, 'not-an-id', { meal: 'lunch', localDate: today(), items: [item] });
    expect(res.status).toBe(404);

    await getCollections(db).foodScans.updateOne(
      { _id: new ObjectId(id) },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    res = await confirm(token, id, { meal: 'lunch', localDate: today(), items: [item] });
    expect(res.status).toBe(404);
    expect((await errorOf(res)).message).toMatch(/expired/);
  });
});

describe('food diary', () => {
  it('groups a day by meal, keeps users apart, and deletes entries', async () => {
    setAiClient(fakeAi(THALI));
    const a = await onboardedUser('a@example.com');
    const b = await onboardedUser('b@example.com');
    const date = today();
    const first = await scanOk(a.token);
    await confirm(a.token, first.id, {
      meal: 'breakfast',
      localDate: date,
      items: [{ itemId: '2', name: 'Roti', grams: 35 }],
    });
    const second = await scanOk(a.token);
    const saved = foodDaySchema.parse(
      await (
        await confirm(a.token, second.id, {
          meal: 'snack',
          localDate: date,
          items: [{ itemId: '1', name: 'Rice', grams: 50 }],
        })
      ).json(),
    );
    expect(saved.meals.breakfast).toHaveLength(1);
    expect(saved.meals.snack).toHaveLength(1);

    // B sees an empty day and cannot delete A's entry.
    const bDay = foodDaySchema.parse(await (await getDay(b.token, date)).json());
    expect(bDay.totals.kcal).toBe(0);
    const entryId = saved.meals.snack[0]!.id;
    const del = (token: string, id: string) =>
      call(withParams(deleteEntryRoute, id), undefined, bearer(token), 'DELETE');
    expect((await del(b.token, entryId)).status).toBe(404);

    const afterDelete = foodDaySchema.parse(await (await del(a.token, entryId)).json());
    expect(afterDelete.meals.snack).toEqual([]);
    expect(afterDelete.totals).toEqual(saved.meals.breakfast[0]!.nutrients);
    expect((await del(a.token, entryId)).status).toBe(404);
  });

  it('validates the date and requires a signed-in user', async () => {
    const { token } = await onboardedUser();
    expect((await getDay(token, 'yesterday')).status).toBe(400);
    const anonymous = await foodDayRoute(
      new Request(`http://localhost/api/v1/food-logs?date=${today()}`),
    );
    expect(anonymous.status).toBe(401);
  });
});
