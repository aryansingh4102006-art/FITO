/**
 * Deletion receipts: recorded with POST /api/v1/me/delete, answered by
 * POST /api/v1/account-deletions/status. In-memory MongoDB and fake users only.
 */
import { randomBytes } from 'node:crypto';
import { apiErrorBodySchema, deletionStatusResponseSchema } from '@fito/shared';
import { Collection, ObjectId, type Db } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as statusRoute } from '@/app/api/v1/account-deletions/status/route';
import { POST as deleteRoute } from '@/app/api/v1/me/delete/route';
import { getDb } from '@/server/db/client';
import { COLLECTIONS, getCollections } from '@/server/db/collections';
import { ensureIndexes, INDEXES } from '@/server/db/indexes';
import { findUnfinishedDeletions } from '@/server/modules/account/maintenance';
import { ACCOUNT_DATA, remainingRecords } from '@/server/modules/account/purge';
import {
  deletionStatus,
  hashReceipt,
  RECEIPT_LIMITS,
  RECEIPT_MESSAGES,
  RECEIPT_RETENTION_DAYS,
} from '@/server/modules/account/receipts';
import { DELETE_MESSAGES } from '@/server/modules/account/service';
import {
  bearer,
  call,
  captureSideEffects,
  loginUser,
  PASSWORD,
  registerUser,
} from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
let effects: ReturnType<typeof captureSideEffects>;
const keys = generateAuthKeys();
const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
});
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
  effects = captureSideEffects();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const newReceipt = () => randomBytes(32).toString('base64url');

async function user(email: string) {
  const session = await registerUser(email);
  return { token: session.tokens.accessToken, userId: new ObjectId(session.user.id) };
}

const deleteWith = (token: string, receipt?: string, password = PASSWORD) =>
  call(
    deleteRoute,
    { password, confirm: 'DELETE', ...(receipt ? { receipt } : {}) },
    bearer(token),
  );

const statusRes = (receipt: unknown, headers: Record<string, string> = {}) =>
  call(statusRoute, { receipt }, headers);

async function statusOf(receipt: string): Promise<string> {
  const res = await statusRes(receipt);
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('private, no-store');
  return deletionStatusResponseSchema.parse(await res.json()).status;
}

const errorOf = async (res: Response) => apiErrorBodySchema.parse(await res.json()).error;
const receipts = () => getCollections(db).accountDeletionReceipts;

/** Makes deleteMany on one collection fail until restored. */
function breakDeletes(collectionName: string) {
  const original = Collection.prototype.deleteMany;
  return vi.spyOn(Collection.prototype, 'deleteMany').mockImplementation(function (
    this: Collection,
    ...args: Parameters<Collection['deleteMany']>
  ) {
    if (this.collectionName === collectionName)
      return Promise.reject(new Error('simulated outage'));
    return original.apply(this, args);
  });
}

/** Makes updateOne on one collection fail until restored. */
function breakUpdates(collectionName: string) {
  const original = Collection.prototype.updateOne;
  return vi.spyOn(Collection.prototype, 'updateOne').mockImplementation(function (
    this: Collection,
    ...args: Parameters<Collection['updateOne']>
  ) {
    if (this.collectionName === collectionName)
      return Promise.reject(new Error('simulated outage'));
    return original.apply(this, args);
  });
}

describe('recording a receipt', () => {
  it('keeps only its SHA-256 hash and the account id, for 30 days, and never logs it', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    const before = Date.now();
    expect((await deleteWith(a.token, receipt)).status).toBe(200);

    const docs = await receipts().find().toArray();
    expect(docs).toHaveLength(1);
    const doc = docs[0]!;
    expect(Object.keys(doc).sort()).toEqual(
      ['_id', 'createdAt', 'expiresAt', 'receiptHash', 'userId'].sort(),
    );
    expect(doc.receiptHash).toBe(hashReceipt(receipt));
    expect(doc.receiptHash).toMatch(/^[a-f0-9]{64}$/);
    expect(doc.userId).toEqual(a.userId);
    const keptMs = doc.expiresAt.getTime() - doc.createdAt.getTime();
    expect(keptMs).toBe(RECEIPT_RETENTION_DAYS * DAY);
    expect(RECEIPT_RETENTION_DAYS).toBe(30);
    expect(doc.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);

    // Nowhere in the database or the logs: not the receipt, not the email.
    for (const name of Object.values(COLLECTIONS)) {
      const dump = JSON.stringify(await db.collection(name).find().toArray());
      expect(dump).not.toContain(receipt);
      expect(dump).not.toContain('a@example.com');
    }
    expect(await statusOf(receipt)).toBe('deleted');
    expect(JSON.stringify(effects.logs)).not.toContain(receipt);
  });

  it('expires through a TTL index on expiresAt', () => {
    expect(INDEXES[COLLECTIONS.accountDeletionReceipts]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
        expect.objectContaining({ key: { receiptHash: 1 }, unique: true }),
      ]),
    );
  });

  it('is kept by the purge, which never counts it as account data left behind', async () => {
    expect(ACCOUNT_DATA.accountDeletionReceipts).toMatchObject({
      kind: 'kept_after_deletion',
      retentionDays: 30,
    });
    const a = await user('a@example.com');
    await deleteWith(a.token, newReceipt());
    expect(await remainingRecords(db, a.userId)).toEqual({});
    expect(await receipts().countDocuments({ userId: a.userId })).toBe(1);
    // Not an orphan for the maintenance report either.
    expect(await findUnfinishedDeletions(db)).toEqual({ pending: [], orphans: [] });
  });

  it('is optional: a request without one deletes the account as before', async () => {
    const a = await user('a@example.com');
    expect((await deleteWith(a.token)).status).toBe(200);
    expect(await remainingRecords(db, a.userId)).toEqual({});
    expect(await receipts().countDocuments()).toBe(0);
  });

  it('is not recorded when the deletion is refused', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    expect((await deleteWith(a.token, receipt, 'not my password')).status).toBe(403);
    expect((await deleteWith(a.token, receipt, PASSWORD.slice(1))).status).toBe(403);
    expect(await receipts().countDocuments()).toBe(0);
    expect(await statusOf(receipt)).toBe('not_found');
  });

  it('is refused for a malformed receipt, before anything changes', async () => {
    const a = await user('a@example.com');
    for (const bad of ['short', `${newReceipt()}x`, `${newReceipt().slice(0, 42)}=`]) {
      const res = await deleteWith(a.token, bad);
      expect(res.status).toBe(400);
      expect(JSON.stringify(await res.json())).not.toContain(bad);
    }
    expect((await getCollections(db).users.findOne({ _id: a.userId }))?.status).toBe('active');
  });

  it('keeps one document when the same receipt is sent again', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    // The first attempt fails at the lock, after the receipt is recorded: the account stays
    // active, so the phone can resend with the same receipt.
    const outage = breakUpdates(COLLECTIONS.users);
    expect((await deleteWith(a.token, receipt)).status).toBe(500);
    outage.mockRestore();
    expect(await receipts().countDocuments()).toBe(1);

    expect((await deleteWith(a.token, receipt)).status).toBe(200);
    expect(await receipts().countDocuments({ receiptHash: hashReceipt(receipt) })).toBe(1);
    expect(await statusOf(receipt)).toBe('deleted');
  });

  it('refuses a receipt already bound to another account, and leaves that account alone', async () => {
    const a = await user('a@example.com');
    const b = await user('b@example.com');
    const receipt = newReceipt();
    const outage = breakDeletes('refresh_tokens');
    expect((await deleteWith(a.token, receipt)).status).toBe(503);
    outage.mockRestore();

    const res = await deleteWith(b.token, receipt);
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toMatchObject({ message: RECEIPT_MESSAGES.unusable });
    expect((await getCollections(db).users.findOne({ _id: b.userId }))?.status).toBe('active');
    const docs = await receipts().find().toArray();
    expect(docs.map((d) => d.userId)).toEqual([a.userId]);
  });
});

describe('POST /account-deletions/status', () => {
  it('says pending while a deletion is unfinished, and deleted once the next sign-in finishes it', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    const outage = breakDeletes('media_objects');
    await getCollections(db).mediaObjects.insertOne({ userId: a.userId } as never);
    expect((await deleteWith(a.token, receipt)).status).toBe(503);
    expect(await statusOf(receipt)).toBe('pending');

    outage.mockRestore();
    const done = await loginUser('a@example.com');
    expect(await errorOf(done)).toMatchObject({ message: DELETE_MESSAGES.deleted });
    expect(await statusOf(receipt)).toBe('deleted');
  });

  it('says not_found for an unknown receipt, or one that differs by a single character', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    await deleteWith(a.token, receipt);
    const last = receipt.at(-1) === 'A' ? 'B' : 'A';
    expect(await statusOf(`${receipt.slice(0, -1)}${last}`)).toBe('not_found');
    expect(await statusOf(newReceipt())).toBe('not_found');
    expect(await statusOf(receipt)).toBe('deleted');
  });

  it('says not_found once the receipt has expired, even before the TTL monitor removes it', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    await deleteWith(a.token, receipt);
    const now = Date.now();
    expect(await deletionStatus(db, receipt, { ip: null, now: new Date(now + 29 * DAY) })).toBe(
      'deleted',
    );
    expect(await deletionStatus(db, receipt, { ip: null, now: new Date(now + 31 * DAY) })).toBe(
      'not_found',
    );
  });

  it('says not_found when the deletion never got as far as the lock', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    const outage = breakUpdates(COLLECTIONS.users);
    expect((await deleteWith(a.token, receipt)).status).toBe(500);
    outage.mockRestore();
    expect((await getCollections(db).users.findOne({ _id: a.userId }))?.status).toBe('active');
    expect(await receipts().countDocuments()).toBe(1);
    expect(await statusOf(receipt)).toBe('not_found');
    // The failure was logged as an unhandled error, without the receipt.
    expect(effects.logs.some((l) => l.msg === 'Unhandled error in route handler')).toBe(true);
    expect(JSON.stringify(effects.logs)).not.toContain(receipt);
  });

  it('a failure to record the receipt changes nothing and logs no receipt', async () => {
    const a = await user('a@example.com');
    const receipt = newReceipt();
    const outage = breakUpdates(COLLECTIONS.accountDeletionReceipts);
    expect((await deleteWith(a.token, receipt)).status).toBe(500);
    outage.mockRestore();
    expect((await getCollections(db).users.findOne({ _id: a.userId }))?.status).toBe('active');
    expect(await receipts().countDocuments()).toBe(0);
    expect(effects.logs.some((l) => l.msg === 'Unhandled error in route handler')).toBe(true);
    expect(JSON.stringify(effects.logs)).not.toContain(receipt);
  });

  it('answers for the receipt only: other accounts are told apart and untouched', async () => {
    const a = await user('a@example.com');
    const b = await user('b@example.com');
    const c = await user('c@example.com');
    const ra = newReceipt();
    const rb = newReceipt();
    expect((await deleteWith(a.token, ra)).status).toBe(200);
    const outage = breakDeletes('media_objects');
    await getCollections(db).mediaObjects.insertOne({ userId: b.userId } as never);
    expect((await deleteWith(b.token, rb)).status).toBe(503);
    outage.mockRestore();

    expect(await statusOf(ra)).toBe('deleted');
    expect(await statusOf(rb)).toBe('pending');
    expect((await getCollections(db).users.findOne({ _id: c.userId }))?.status).toBe('active');
    // The answer is only the status: no id, email or time.
    const body = await (await statusRes(ra)).json();
    expect(body).toEqual({ status: 'deleted' });
  });

  it('refuses a malformed receipt without echoing it', async () => {
    for (const bad of ['', 'x'.repeat(44), 'a'.repeat(42) + '!', 42, null]) {
      const res = await statusRes(bad);
      expect(res.status).toBe(400);
      if (typeof bad === 'string' && bad)
        expect(JSON.stringify(await res.json())).not.toContain(bad);
    }
  });

  it('limits checks per receipt, even when the caller IP is unknown', async () => {
    const receipt = newReceipt();
    const other = newReceipt();
    for (let i = 0; i < RECEIPT_LIMITS.statusReceipt.limit; i += 1)
      expect((await statusRes(receipt)).status).toBe(200);
    const limited = await statusRes(receipt);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await statusRes(other)).status).toBe(200);
  });

  it('limits checks per IP behind a trusted proxy', async () => {
    await useServerEnv({ MONGODB_URI: mongo.uri, ...keys, TRUST_PROXY: 'true' });
    const headers = { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' };
    for (let i = 0; i < RECEIPT_LIMITS.statusIp.limit; i += 1)
      expect((await statusRes(newReceipt(), headers)).status).toBe(200);
    expect((await statusRes(newReceipt(), headers)).status).toBe(429);
    expect((await statusRes(newReceipt(), { 'x-forwarded-for': '198.51.100.4' })).status).toBe(200);
  });

  it('never logs a receipt it is asked about', async () => {
    const receipt = newReceipt();
    await statusRes(receipt);
    await statusRes(`${receipt}!`);
    expect(JSON.stringify(effects.logs)).not.toContain(receipt);
  });
});
