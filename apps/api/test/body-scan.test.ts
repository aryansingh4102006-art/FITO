import { randomBytes, randomUUID } from 'node:crypto';
import {
  apiErrorBodySchema,
  BODY_SCAN_DISCLAIMER,
  bodyScanListSchema,
  bodyScanSchema,
  localDateIn,
  meResponseSchema,
  type UpdateMeRequest,
} from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PUT as consentsRoute } from '@/app/api/v1/me/consents/route';
import { PATCH as patchMeRoute } from '@/app/api/v1/me/route';
import { DELETE as deletePhotoRoute } from '@/app/api/v1/progress-photos/[id]/route';
import { POST as uploadPhotoRoute } from '@/app/api/v1/progress-photos/route';
import { DELETE as deleteScanRoute, GET as getScanRoute } from '@/app/api/v1/scans/body/[id]/route';
import { POST as saveScanRoute } from '@/app/api/v1/scans/body/[id]/save/route';
import { GET as listScansRoute, POST as scanRoute } from '@/app/api/v1/scans/body/route';
import {
  AiCallError,
  setAiClient,
  type AiClient,
  type StructuredRequest,
} from '@/server/ai/gemini';
import { BODY_SCAN_PROMPT_VERSION, type ModelBodyScan } from '@/server/ai/prompts/body-scan';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { bodyFatRange, sanitiseBodyScan } from '@/server/modules/body-scan/sanitise';
import {
  AI_BODY_CONSENT_REQUIRED,
  BODY_SCAN_NOT_CONFIGURED,
} from '@/server/modules/body-scan/service';
import { bearer, call, captureSideEffects, registerUser } from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
const keys = generateAuthKeys();
const MEDIA_KEY = randomBytes(32).toString('base64');

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  setAiClient(undefined);
  await mongo.stop();
  await useServerEnv({});
}, 60_000);
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys, MEDIA_ENCRYPTION_KEY: MEDIA_KEY });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
  captureSideEffects();
  setAiClient(undefined);
});

// A structurally valid JPEG with EXIF (a "GPS" marker) and a comment, which must be stripped.
function seg(marker: number, payload: Buffer) {
  const length = Buffer.alloc(2);
  length.writeUInt16BE(payload.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, payload]);
}
function jpeg({ width = 720, height = 1280 } = {}) {
  const sof = Buffer.alloc(15);
  sof[0] = 8;
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  sof[5] = 3;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    seg(0xe1, Buffer.from('Exif\u0000\u0000GPS 51.5072N 0.1276W', 'latin1')),
    seg(0xfe, Buffer.from('Taken at home', 'latin1')),
    seg(0xdb, Buffer.alloc(65, 1)),
    seg(0xc0, sof),
    seg(0xda, Buffer.alloc(10, 0)),
    Buffer.alloc(400, 0x55),
    Buffer.from([0xff, 0xd9]),
  ]);
}
const b64 = (buf: Buffer) => buf.toString('base64');
const photo = (pose: string, data = b64(jpeg())) => ({
  pose,
  image: { mimeType: 'image/jpeg', data },
});
const request = (poses = ['front', 'side', 'back'], requestId = randomUUID()) => ({
  requestId,
  photos: poses.map((p) => photo(p)),
});

/** A careful, uncertain answer as Gemini might give it. */
const ANSWER: ModelBodyScan = {
  personDetected: true,
  appearsMinor: false,
  photos: [
    { pose: 'front', usable: true, issues: [] },
    { pose: 'side', usable: true, issues: [] },
    { pose: 'back', usable: true, issues: ['too_dark'] },
  ],
  summary: 'Balanced upper body with visible shoulder development.',
  observations: [
    { area: 'shoulders', note: 'Rounded deltoids are visible from the front.', confidence: 0.7 },
    { area: 'core', note: 'Some abdominal outline in this light.', confidence: 0.45 },
    { area: 'shoulders', note: 'A duplicate area that should be dropped.', confidence: 0.9 },
  ],
  posture: {
    assessable: true,
    notes: [{ note: 'Head sits slightly forward of the shoulders.', confidence: 0.55 }],
  },
  trackingSuggestions: ['Retake in the same spot and light each month.'],
  bodyFat: { estimable: true, lowPct: 16.4, highPct: 18.2, confidence: 0.5 },
  limitations: ['The back photo is dim.'],
  overallConfidence: 0.8,
};

interface FakeAi extends AiClient {
  calls: StructuredRequest[];
}

/** Answers (or failures) in order; the last one repeats. */
function fakeAi(...answers: unknown[]): FakeAi {
  const calls: StructuredRequest[] = [];
  return {
    calls,
    async generateStructured(req) {
      calls.push(req);
      const next = answers.length > 1 ? answers.shift() : answers[0];
      if (next instanceof AiCallError) throw next;
      return { value: structuredClone(next), usage: { inputTokens: 3000, outputTokens: 400 } };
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

async function consent(token: string, body: Record<string, boolean>) {
  const res = await call(consentsRoute, body, bearer(token), 'PUT');
  expect(res.status).toBe(200);
  return meResponseSchema.parse(await res.json());
}

async function user(email = 'lifter@example.com', aiBodyPhotos = true) {
  const { tokens, user: u } = await registerUser(email);
  const token = tokens.accessToken;
  expect((await call(patchMeRoute, ONBOARDING, bearer(token), 'PATCH')).status).toBe(200);
  if (aiBodyPhotos) await consent(token, { aiBodyPhotos: true });
  return { token, userId: u.id };
}

type Route = (
  req: Request,
  ctx?: { params?: Promise<Record<string, string>> },
) => Promise<Response>;
const withId = (route: Route, id: string) => (req: Request) =>
  route(req, { params: Promise.resolve({ id }) });

const scan = (token: string, body: unknown = request()) => call(scanRoute, body, bearer(token));
async function scanOk(token: string, body: unknown = request()) {
  const res = await scan(token, body);
  expect(res.status).toBe(201);
  return bodyScanSchema.parse(await res.json());
}
const save = (token: string, id: string, photoIds: string[] = []) =>
  call(withId(saveScanRoute, id), { photoIds }, bearer(token));
const getScan = (token: string, id: string) =>
  call(withId(getScanRoute, id), undefined, bearer(token), 'GET');
const deleteScan = (token: string, id: string) =>
  call(withId(deleteScanRoute, id), undefined, bearer(token), 'DELETE');
const list = async (token: string) => {
  const res = await call(listScansRoute, undefined, bearer(token), 'GET');
  expect(res.status).toBe(200);
  return bodyScanListSchema.parse(await res.json());
};
const errorOf = async (res: Response) => apiErrorBodySchema.parse(await res.json()).error;

async function uploadPhoto(token: string, pose = 'front') {
  const res = await call(
    uploadPhotoRoute,
    {
      pose,
      localDate: localDateIn('Asia/Kolkata', new Date()),
      image: { mimeType: 'image/jpeg', data: b64(jpeg({ width: 640, height: 800 })) },
      thumbnail: { mimeType: 'image/jpeg', data: b64(jpeg({ width: 288, height: 360 })) },
    },
    bearer(token),
  );
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

// -----------------------------------------------------------------------------------------------

describe('POST /scans/body: authentication and consent', () => {
  it('requires a signed-in user', async () => {
    setAiClient(fakeAi(ANSWER));
    expect((await call(scanRoute, request())).status).toBe(401);
    expect((await call(listScansRoute, undefined, {}, 'GET')).status).toBe(401);
  });

  it('refuses without AI body-photo consent and never calls the AI', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user('noconsent@example.com', false);
    const res = await scan(token);
    expect(res.status).toBe(403);
    const error = await errorOf(res);
    expect(error.message).toBe(AI_BODY_CONSENT_REQUIRED);
    expect(error.details).toEqual([{ reason: 'AI_BODY_PHOTOS_CONSENT_REQUIRED' }]);
    expect(ai.calls).toHaveLength(0);
  });

  it('keeps food-photo and photo-storage consent separate from body-photo consent', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user('separate@example.com', false);
    const me = await consent(token, { aiFoodPhotos: true, storeBodyPhotos: true });
    expect(me.consents.aiBodyPhotos).toBeNull();
    expect((await scan(token)).status).toBe(403);
    expect(ai.calls).toHaveLength(0);

    const granted = await consent(token, { aiBodyPhotos: true });
    expect(granted.consents.aiBodyPhotos?.policyVersion).toBeTruthy();
    expect(granted.consents.aiFoodPhotos).not.toBeNull();
  });

  it('says so when the AI is not configured', async () => {
    const { token } = await user();
    const res = await scan(token);
    expect(res.status).toBe(503);
    expect((await errorOf(res)).message).toBe(BODY_SCAN_NOT_CONFIGURED);
  });
});

describe('POST /scans/body: image validation', () => {
  it.each([
    ['no photos', { requestId: randomUUID(), photos: [] }],
    [
      'four photos',
      { requestId: randomUUID(), photos: ['front', 'side', 'back', 'front'].map((p) => photo(p)) },
    ],
    ['duplicate poses', { requestId: randomUUID(), photos: [photo('front'), photo('front')] }],
    ['a bad request id', { requestId: 'not-a-uuid', photos: [photo('front')] }],
    [
      'a PNG mime type',
      {
        requestId: randomUUID(),
        photos: [{ pose: 'front', image: { mimeType: 'image/png', data: b64(jpeg()) } }],
      },
    ],
  ])('rejects %s', async (_label, body) => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user();
    expect((await scan(token, body)).status).toBe(400);
    expect(ai.calls).toHaveLength(0);
  });

  it('rejects bytes that are not a JPEG, whatever the mime type says', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user();
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(600, 1)]);
    const res = await scan(token, { requestId: randomUUID(), photos: [photo('front', b64(png))] });
    expect(res.status).toBe(400);
    expect(ai.calls).toHaveLength(0);
  });

  it('rejects photos too small to analyse', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user();
    const tiny = b64(jpeg({ width: 300, height: 400 }));
    const res = await scan(token, { requestId: randomUUID(), photos: [photo('front', tiny)] });
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toMatch(/too small/);
    expect(ai.calls).toHaveLength(0);
  });

  it('rejects a photo over the size limit', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user();
    const big = Buffer.concat([
      jpeg().subarray(0, -2),
      Buffer.alloc(1_100_000, 0x55),
      Buffer.from([0xff, 0xd9]),
    ]);
    const res = await scan(token, { requestId: randomUUID(), photos: [photo('front', b64(big))] });
    expect([400, 413]).toContain(res.status);
    expect(ai.calls).toHaveLength(0);
  });

  it('strips EXIF and comments before the photos reach the AI, labelled by pose', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user();
    await scanOk(token);
    const sent = ai.calls[0]?.images ?? [];
    expect(sent.map((i) => i.label)).toEqual(['Front photo', 'Side photo', 'Back photo']);
    for (const { image } of sent) {
      const bytes = Buffer.from(image.data, 'base64').toString('latin1');
      expect(bytes).not.toContain('GPS');
      expect(bytes).not.toContain('Taken at home');
    }
  });
});

describe('POST /scans/body: results', () => {
  it('returns a cautious draft with ranges, confidence levels and the disclaimer', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    const res = await scan(token);
    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toMatch(/no-store/);
    const result = bodyScanSchema.parse(await res.json());
    expect(result.status).toBe('draft');
    expect(result.analysable).toBe(true);
    expect(result.expiresAt).not.toBeNull();
    expect(result.disclaimer).toBe(BODY_SCAN_DISCLAIMER);
    // One note per area.
    expect(result.observations.map((o) => o.area)).toEqual(['shoulders', 'core']);
    // Widened to at least five points and whole numbers: never false precision.
    expect(result.bodyFatEstimate).toMatchObject({ lowPct: 15, highPct: 20 });
    // A quality issue caps the overall confidence.
    expect(result.overallConfidence).not.toBe('high');
    expect(result.qualityIssues).toEqual([{ pose: 'back', issue: 'too_dark' }]);
  });

  it('writes an audit record with metadata only', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    await scanOk(token);
    const audits = await getCollections(db).aiRequests.find({ feature: 'body_scan' }).toArray();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ status: 'success', promptVersion: BODY_SCAN_PROMPT_VERSION });
    const text = JSON.stringify(audits[0]);
    expect(text).not.toContain(b64(jpeg()).slice(0, 40));
    expect(text).not.toContain('deltoids');
  });

  it('never stores the photos', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    await scanOk(token);
    expect(await getCollections(db).progressPhotos.countDocuments()).toBe(0);
    expect(await getCollections(db).mediaObjects.countDocuments()).toBe(0);
    const stored = JSON.stringify(await getCollections(db).bodyScans.findOne({}));
    expect(stored).not.toContain(b64(jpeg()).slice(0, 40));
  });

  it('returns an unanalysable result, not invented findings, when nobody is in the photo', async () => {
    setAiClient(
      fakeAi({
        ...ANSWER,
        personDetected: false,
        photos: [{ pose: 'front', usable: false, issues: [] }],
        summary: 'Made up',
      }),
    );
    const { token } = await user();
    const result = await scanOk(token, request(['front']));
    expect(result.analysable).toBe(false);
    expect(result.summary).toBeNull();
    expect(result.observations).toEqual([]);
    expect(result.bodyFatEstimate).toBeNull();
    expect(result.qualityIssues).toContainEqual({ pose: null, issue: 'no_person' });
    // Nothing to save.
    expect((await save(token, result.id)).status).toBe(409);
  });

  it('returns nothing about a person who appears to be a minor', async () => {
    setAiClient(fakeAi({ ...ANSWER, appearsMinor: true }));
    const { token } = await user();
    const result = await scanOk(token);
    expect(result.analysable).toBe(false);
    expect(result.observations).toEqual([]);
    expect(result.limitations.join(' ')).toMatch(/adult/i);
  });

  it('drops a low-confidence body-fat guess instead of showing it', async () => {
    setAiClient(
      fakeAi({ ...ANSWER, bodyFat: { estimable: true, lowPct: 20, highPct: 22, confidence: 0.2 } }),
    );
    const { token } = await user();
    expect((await scanOk(token)).bodyFatEstimate).toBeNull();
  });
});

describe('POST /scans/body: AI failures', () => {
  it.each([
    ['timeout', 'took too long'],
    ['rate_limited', 'busy'],
    ['unauthorized', 'temporarily unavailable'],
  ] as const)('maps a %s failure to a safe 503 and frees the request id', async (failure, text) => {
    const ai = fakeAi(new AiCallError(failure, 'nope'), ANSWER);
    setAiClient(ai);
    const { token } = await user();
    const body = request();
    const res = await scan(token, body);
    expect(res.status).toBe(503);
    expect((await errorOf(res)).message).toMatch(new RegExp(text));
    expect(ai.calls).toHaveLength(1);
    expect(await getCollections(db).bodyScans.countDocuments()).toBe(0);
    const audit = await getCollections(db).aiRequests.findOne({ feature: 'body_scan' });
    expect(audit).toMatchObject({ status: 'error', errorCode: failure });
    // The same request can be retried.
    expect((await scan(token, body)).status).toBe(201);
  });

  it('turns a safety rejection into a retake message', async () => {
    setAiClient(fakeAi(new AiCallError('rejected', 'blocked')));
    const { token } = await user();
    expect((await scan(token)).status).toBe(400);
  });

  it('retries once when the answer does not match the schema', async () => {
    const ai = fakeAi({ nonsense: true }, ANSWER);
    setAiClient(ai);
    const { token } = await user();
    await scanOk(token);
    expect(ai.calls).toHaveLength(2);
  });

  it('gives up after two bad answers', async () => {
    const ai = fakeAi({ nonsense: true });
    setAiClient(ai);
    const { token } = await user();
    expect((await scan(token)).status).toBe(503);
    expect(ai.calls).toHaveLength(2);
    const audit = await getCollections(db).aiRequests.findOne({ feature: 'body_scan' });
    expect(audit).toMatchObject({ status: 'validation_failed', attempts: 2 });
  });
});

describe('POST /scans/body: duplicates and rate limits', () => {
  it('replays a repeated request id without a second AI call', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user();
    const body = request();
    const first = await scanOk(token, body);
    const again = await scan(token, body);
    expect(again.status).toBe(200);
    expect(bodyScanSchema.parse(await again.json()).id).toBe(first.id);
    expect(ai.calls).toHaveLength(1);
  });

  it('answers 409 while the same request is still being analysed', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token, userId } = await user();
    const body = request();
    await getCollections(db).bodyScans.insertOne({
      _id: new ObjectId(),
      userId: new ObjectId(userId),
      requestId: body.requestId,
      status: 'processing',
      localDate: '2026-12-21',
      poses: ['front'],
      photoIds: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect((await scan(token, body)).status).toBe(409);
  });

  it('limits bursts of scans', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    for (let i = 0; i < 3; i += 1) await scanOk(token);
    expect((await scan(token)).status).toBe(429);
  });
});

describe('saving, history and ownership', () => {
  it('saves a draft into the private history and lists it newest first', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    const first = await scanOk(token);
    const second = await scanOk(token);
    expect((await list(token)).scans).toEqual([]);

    expect((await save(token, first.id)).status).toBe(200);
    const res = await save(token, second.id);
    const saved = bodyScanSchema.parse(await res.json());
    expect(saved.status).toBe('saved');
    expect(saved.expiresAt).toBeNull();
    // Saving twice is harmless.
    expect((await save(token, second.id)).status).toBe(200);

    const history = await list(token);
    expect(history.scans.map((s) => s.id)).toEqual([second.id, first.id]);
    const doc = await getCollections(db).bodyScans.findOne({ _id: new ObjectId(second.id) });
    expect(doc?.expiresAt).toBeUndefined();
  });

  it("hides, refuses and won't delete another user's scans", async () => {
    setAiClient(fakeAi(ANSWER));
    const owner = await user('owner@example.com');
    const other = await user('other@example.com');
    const result = await scanOk(owner.token);
    expect((await getScan(other.token, result.id)).status).toBe(404);
    expect((await save(other.token, result.id)).status).toBe(404);
    expect((await deleteScan(other.token, result.id)).status).toBe(404);
    expect((await getScan(owner.token, result.id)).status).toBe(200);
    expect((await getScan(owner.token, 'not-an-id')).status).toBe(404);
  });

  it("won't link another user's progress photos", async () => {
    setAiClient(fakeAi(ANSWER));
    const owner = await user('owner@example.com');
    const other = await user('other@example.com');
    await consent(other.token, { storeBodyPhotos: true });
    const theirs = await uploadPhoto(other.token);
    const result = await scanOk(owner.token);
    expect((await save(owner.token, result.id, [theirs])).status).toBe(404);
  });

  it('links kept photos, and drops them when the photo or the storage consent goes', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    await consent(token, { storeBodyPhotos: true });
    const front = await uploadPhoto(token, 'front');
    const side = await uploadPhoto(token, 'side');
    const result = await scanOk(token);
    const saved = bodyScanSchema.parse(await (await save(token, result.id, [front, side])).json());
    expect(saved.photoIds).toEqual([front, side]);

    const del = await call(withId(deletePhotoRoute, front), undefined, bearer(token), 'DELETE');
    expect(del.ok).toBe(true);
    expect((await list(token)).scans[0]?.photoIds).toEqual([side]);

    await consent(token, { storeBodyPhotos: false });
    const after = (await list(token)).scans[0];
    expect(after?.photoIds).toEqual([]);
    // The AI result itself is kept: it holds no photos.
    expect(after?.id).toBe(result.id);
  });

  it('deletes a scan', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    const result = await scanOk(token);
    await save(token, result.id);
    expect((await deleteScan(token, result.id)).status).toBe(200);
    expect((await getScan(token, result.id)).status).toBe(404);
    expect((await list(token)).scans).toEqual([]);
  });

  it('withdrawing AI consent removes drafts, keeps saved history and blocks new scans', async () => {
    const ai = fakeAi(ANSWER);
    setAiClient(ai);
    const { token } = await user();
    const kept = await scanOk(token);
    await save(token, kept.id);
    const draft = await scanOk(token);

    const me = await consent(token, { aiBodyPhotos: false });
    expect(me.consents.aiBodyPhotos).toBeNull();
    expect((await getScan(token, draft.id)).status).toBe(404);
    expect((await list(token)).scans.map((s) => s.id)).toEqual([kept.id]);

    const calls = ai.calls.length;
    expect((await scan(token)).status).toBe(403);
    expect(ai.calls).toHaveLength(calls);
  });

  it('never touches manual body measurements', async () => {
    setAiClient(fakeAi(ANSWER));
    const { token } = await user();
    const before = await getCollections(db).bodyMeasurements.countDocuments();
    const result = await scanOk(token);
    await save(token, result.id);
    expect(await getCollections(db).bodyMeasurements.countDocuments()).toBe(before);
  });
});

describe('sanitiseBodyScan and bodyFatRange', () => {
  it('widens, rounds and clamps ranges, and rejects nonsense', () => {
    expect(bodyFatRange(16.4, 18.2)).toEqual({ lowPct: 15, highPct: 20 });
    expect(bodyFatRange(12, 22)).toEqual({ lowPct: 12, highPct: 22 });
    expect(bodyFatRange(1, 2)).toBeNull();
    expect(bodyFatRange(2, 4)).toEqual({ lowPct: 3, highPct: 8 });
    expect(bodyFatRange(Number.NaN, 20)).toBeNull();
    expect(bodyFatRange(80, 90)).toBeNull();
  });

  it('ignores quality issues for poses that were not sent', () => {
    const r = sanitiseBodyScan(ANSWER, ['front', 'side']);
    expect(r.qualityIssues).toEqual([]);
  });

  it('caps posture confidence without a usable side photo', () => {
    const r = sanitiseBodyScan(
      {
        ...ANSWER,
        photos: [{ pose: 'front', usable: true, issues: [] }],
        posture: { assessable: true, notes: [{ note: 'Upright', confidence: 0.95 }] },
      },
      ['front'],
    );
    for (const n of r.posture.notes) expect(n.confidence).toBeLessThanOrEqual(0.6);
    expect(r.limitations.length).toBeGreaterThan(0);
  });

  it('drops a body-fat estimate the model says it cannot make', () => {
    const r = sanitiseBodyScan(
      { ...ANSWER, bodyFat: { estimable: false, lowPct: 15, highPct: 20, confidence: 0.9 } },
      ['front', 'side', 'back'],
    );
    expect(r.bodyFatEstimate).toBeNull();
  });
});
