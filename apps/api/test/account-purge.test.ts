/**
 * Account purge (modules/account/purge.ts) against an in-memory MongoDB with fake users only.
 */
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/server/db/client';
import { COLLECTIONS, getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import {
  ACCOUNT_DATA,
  AccountStillActiveError,
  OWNED_COLLECTIONS,
  purgeAccount,
  remainingRecords,
} from '@/server/modules/account/purge';
import { startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
});
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
});

const NOW = new Date('2026-12-21T10:00:00Z');
// Far enough ahead that the TTL monitor never removes seeded records during a test.
const LATER = new Date(Date.now() + 7 * 864e5);

async function insertUser(status: 'active' | 'pending_deletion', email: string) {
  const _id = new ObjectId();
  await getCollections(db).users.insertOne({
    _id,
    email,
    authProviders: [{ provider: 'password' }],
    status,
    preferences: {
      units: 'metric',
      weekStartsOn: 1,
      notifications: { workoutReminders: false, mealReminders: false },
    },
    consents: { terms: { at: NOW, version: '2026-12' } },
    createdAt: NOW,
    updatedAt: NOW,
  });
  return _id;
}

/** One or two records in every owned collection, with unique-index fields distinct per user. */
async function seedEverything(userId: ObjectId) {
  const c = getCollections(db);
  const tag = userId.toHexString();
  const base = { userId, createdAt: NOW };
  const insert = (key: (typeof OWNED_COLLECTIONS)[number], docs: object[]) =>
    (c[key] as unknown as { insertMany(d: object[]): Promise<unknown> }).insertMany(docs);

  await insert('refreshTokens', [
    {
      ...base,
      tokenHash: `a-${tag}`,
      familyId: `f1-${tag}`,
      expiresAt: new Date(NOW.getTime() + 864e5),
    },
    {
      ...base,
      tokenHash: `b-${tag}`,
      familyId: `f2-${tag}`,
      expiresAt: new Date(NOW.getTime() + 864e5),
    },
  ]);
  await insert('authCodes', [
    { ...base, purpose: 'email_verification', codeHash: 'h', attempts: 0, expiresAt: LATER },
  ]);
  await insert('mediaObjects', [
    { ...base, kind: 'progress_photo', contentType: 'image/jpeg', bytes: 3, keyVersion: 1 },
    { ...base, kind: 'progress_photo_thumb', contentType: 'image/jpeg', bytes: 1, keyVersion: 1 },
  ]);
  await insert('progressPhotos', [{ ...base, pose: 'front', localDate: '2026-12-20' }]);
  await insert('bodyScans', [{ ...base, requestId: `r-${tag}`, status: 'saved', photoIds: [] }]);
  await insert('foodScans', [{ ...base, status: 'confirmed', items: [] }]);
  await insert('foodLogEntries', [
    { ...base, localDate: '2026-12-20', loggedAt: NOW, name: 'Dal' },
  ]);
  await insert('foodFavourites', [{ ...base, foodRef: { source: 'catalog', id: `dal-${tag}` } }]);
  await insert('aiRequests', [{ ...base, feature: 'food_scan', status: 'success' }]);
  await insert('nutritionTargets', [{ ...base, effectiveFrom: '2026-12-01' }]);
  await insert('bodyMeasurements', [{ ...base, measuredAt: NOW, localDate: '2026-12-20' }]);
  await insert('workoutSessions', [{ ...base, clientId: `c-${tag}`, startedAt: NOW }]);
  await insert('exerciseRecords', [{ ...base, exerciseId: `squat-${tag}` }]);
  await insert('workoutPlans', [{ ...base, status: 'archived', updatedAt: NOW }]);
  // Custom foods are keyed on ownerId, not userId.
  await getCollections(db).foods.insertOne({
    ownerId: userId,
    source: 'user',
    name: `Mum's dal ${tag}`,
    createdAt: NOW,
  } as never);
}

/** Number of documents per collection, for comparing before and after. */
async function census(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const name of Object.values(COLLECTIONS))
    out[name] = await db.collection(name).countDocuments();
  return out;
}

async function countsFor(userId: ObjectId): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const [key, name] of Object.entries(COLLECTIONS)) {
    const rule = ACCOUNT_DATA[key as keyof typeof COLLECTIONS];
    const filter =
      rule.kind === 'owned'
        ? { [rule.field]: userId }
        : rule.kind === 'account'
          ? { _id: userId }
          : null;
    if (filter) out[name] = await db.collection(name).countDocuments(filter);
  }
  return out;
}

/** Makes `deleteMany` on one collection fail the first `failures` times. */
function flakyDb(real: Db, collectionName: string, failures: number): Db {
  let left = failures;
  return new Proxy(real, {
    get(target, prop, receiver) {
      if (prop !== 'collection') return Reflect.get(target, prop, receiver);
      return (name: string) => {
        const col = target.collection(name);
        if (name !== collectionName) return col;
        return new Proxy(col, {
          get(t, p, r) {
            if (p === 'deleteMany' && left > 0)
              return async () => {
                left -= 1;
                throw new Error('simulated network error');
              };
            const value = Reflect.get(t, p, r);
            return typeof value === 'function' ? value.bind(t) : value;
          },
        });
      };
    },
  });
}

describe('ACCOUNT_DATA', () => {
  it('has a deletion rule for every collection, and only for real collections', () => {
    expect(Object.keys(ACCOUNT_DATA).sort()).toEqual(Object.keys(COLLECTIONS).sort());
  });

  it('keeps only rate-limit counters, which hold no personal data', () => {
    const kept = Object.entries(ACCOUNT_DATA).filter(([, r]) => r.kind === 'not_personal');
    expect(kept.map(([k]) => k)).toEqual(['rateLimits']);
  });

  it('keeps only deletion receipts after the account is gone, and only for a limited time', () => {
    const kept = Object.entries(ACCOUNT_DATA).filter(([, r]) => r.kind === 'kept_after_deletion');
    expect(kept.map(([k]) => k)).toEqual(['accountDeletionReceipts']);
    expect(ACCOUNT_DATA.accountDeletionReceipts.retentionDays).toBe(30);
  });

  it('deletes sessions first, so nothing can be refreshed while the rest goes', () => {
    expect(OWNED_COLLECTIONS[0]).toBe('refreshTokens');
    expect(OWNED_COLLECTIONS).toHaveLength(15);
  });

  it('knows every collection the app creates', async () => {
    const a = await insertUser('pending_deletion', 'a@example.com');
    await seedEverything(a);
    const existing = (await db.listCollections().toArray()).map((c) => c.name);
    const known = new Set<string>(Object.values(COLLECTIONS));
    expect(existing.filter((name) => !known.has(name))).toEqual([]);
  });
});

describe('purgeAccount', () => {
  it('leaves the deletion receipt in place: it is what tells the phone the deletion finished', async () => {
    const a = await insertUser('pending_deletion', 'a@example.com');
    await getCollections(db).accountDeletionReceipts.insertOne({
      _id: new ObjectId(),
      receiptHash: 'f'.repeat(64),
      userId: a,
      createdAt: NOW,
      expiresAt: LATER,
    });
    expect(await purgeAccount(db, a)).toMatchObject({ complete: true });
    expect(await remainingRecords(db, a)).toEqual({});
    expect(await getCollections(db).accountDeletionReceipts.countDocuments({ userId: a })).toBe(1);
  });

  it("deletes every record of the account and the account, and nothing of anyone else's", async () => {
    const a = await insertUser('pending_deletion', 'a@example.com');
    const b = await insertUser('active', 'b@example.com');
    await seedEverything(a);
    await seedEverything(b);
    await db
      .collection('rate_limits')
      .insertOne({ _id: 'hash' as never, count: 1, expiresAt: LATER });

    const before = await countsFor(a);
    // Every collection really holds data for A, so the test proves each one is purged.
    for (const [name, n] of Object.entries(before)) expect([name, n > 0]).toEqual([name, true]);
    const bBefore = await countsFor(b);

    const result = await purgeAccount(db, a);

    expect(result).toMatchObject({ complete: true, attempts: 1 });
    expect(Object.values(await countsFor(a)).every((n) => n === 0)).toBe(true);
    expect(await remainingRecords(db, a)).toEqual({});
    expect(await countsFor(b)).toEqual(bBefore);
    expect(await db.collection('rate_limits').countDocuments()).toBe(1);
  });

  it('reports what it deleted', async () => {
    const a = await insertUser('pending_deletion', 'a@example.com');
    await seedEverything(a);
    const result = await purgeAccount(db, a);
    if (!result.complete) throw new Error('expected complete');
    expect(result.deleted).toMatchObject({ users: 1, refreshTokens: 2, mediaObjects: 2, foods: 1 });
  });

  it('refuses to touch an active account', async () => {
    const b = await insertUser('active', 'b@example.com');
    await seedEverything(b);
    const before = await census();
    await expect(purgeAccount(db, b)).rejects.toBeInstanceOf(AccountStillActiveError);
    expect(await census()).toEqual(before);
  });

  it('is safe to run again, and finishes when only orphaned records are left', async () => {
    const a = await insertUser('pending_deletion', 'a@example.com');
    await seedEverything(a);
    expect((await purgeAccount(db, a)).complete).toBe(true);
    expect(await purgeAccount(db, a)).toEqual({ complete: true, deleted: {}, attempts: 1 });

    // A late write after the account document was gone.
    await getCollections(db).aiRequests.insertOne({ userId: a, createdAt: NOW } as never);
    const result = await purgeAccount(db, a);
    expect(result).toMatchObject({ complete: true, deleted: { aiRequests: 1 } });
  });

  it('retries a failing step and still finishes', async () => {
    const a = await insertUser('pending_deletion', 'a@example.com');
    await seedEverything(a);
    const result = await purgeAccount(flakyDb(db, 'media_objects', 2), a);
    expect(result).toMatchObject({ complete: true, attempts: 3 });
    expect(await remainingRecords(db, a)).toEqual({});
  });

  it('never reports success while records remain, and keeps the account locked for a retry', async () => {
    const a = await insertUser('pending_deletion', 'a@example.com');
    await seedEverything(a);
    const result = await purgeAccount(flakyDb(db, 'media_objects', 99), a);

    expect(result.complete).toBe(false);
    if (result.complete) return;
    expect(result.remaining).toMatchObject({ mediaObjects: 2, users: 1 });
    // The account document stays (locked), so the deletion can be found and finished later.
    const account = await getCollections(db).users.findOne({ _id: a });
    expect(account?.status).toBe('pending_deletion');

    expect(await purgeAccount(db, a)).toMatchObject({ complete: true });
    expect(await remainingRecords(db, a)).toEqual({});
  });
});
