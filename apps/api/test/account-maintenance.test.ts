/**
 * Deletion maintenance (modules/account/maintenance.ts, used by scripts/accounts-purge.ts) against
 * an in-memory MongoDB with fake users only.
 */
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import {
  findUnfinishedDeletions,
  finishUnfinishedDeletions,
  parsePurgeArgs,
} from '@/server/modules/account/maintenance';
import { remainingRecords } from '@/server/modules/account/purge';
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
const LATER = new Date(Date.now() + 7 * 864e5);

async function insertUser(status: 'active' | 'pending_deletion', email: string) {
  const _id = new ObjectId();
  await getCollections(db).users.insertOne({
    _id,
    email,
    authProviders: [{ provider: 'password' }],
    status,
    ...(status === 'pending_deletion' ? { deletionRequestedAt: NOW } : {}),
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

/** A few records owned by `userId`: a session, a food scan, an AI log and a custom food. */
async function seedRecords(userId: ObjectId) {
  const c = getCollections(db);
  const tag = userId.toHexString();
  const raw = (key: keyof typeof c) => db.collection(c[key].collectionName);
  await raw('refreshTokens').insertOne({
    userId,
    tokenHash: `t-${tag}`,
    familyId: `f-${tag}`,
    createdAt: NOW,
    expiresAt: LATER,
  });
  await raw('foodScans').insertOne({ userId, status: 'confirmed', items: [], createdAt: NOW });
  await raw('aiRequests').insertOne({
    userId,
    feature: 'food_scan',
    status: 'success',
    createdAt: NOW,
  });
  await raw('foods').insertOne({ ownerId: userId, name: `Dal ${tag}`, createdAt: NOW });
}

/** Every document in the database, to show that a report changes nothing. */
async function census() {
  const counts: Record<string, number> = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray())
    counts[name] = await db.collection(name).countDocuments();
  return counts;
}

describe('findUnfinishedDeletions', () => {
  it('lists locked accounts and orphaned records, never active accounts, and changes nothing', async () => {
    const active = await insertUser('active', 'active@example.test');
    const locked = await insertUser('pending_deletion', 'locked@example.test');
    const gone = new ObjectId(); // records whose account no longer exists
    await seedRecords(active);
    await seedRecords(locked);
    await seedRecords(gone);
    const before = await census();

    const report = await findUnfinishedDeletions(db);

    expect(report.pending).toEqual([
      {
        userId: locked.toHexString(),
        requestedAt: NOW.toISOString(),
        remaining: { users: 1, refreshTokens: 1, foodScans: 1, aiRequests: 1, foods: 1 },
      },
    ]);
    expect(report.orphans).toEqual([
      {
        userId: gone.toHexString(),
        records: { refreshTokens: 1, foodScans: 1, aiRequests: 1, foods: 1 },
      },
    ]);
    const listed = JSON.stringify(report);
    expect(listed).not.toContain(active.toHexString());
    expect(listed).not.toContain('@example.test');
    expect(await census()).toEqual(before);
  });

  it('reports nothing when every deletion has finished', async () => {
    await seedRecords(await insertUser('active', 'active@example.test'));
    expect(await findUnfinishedDeletions(db)).toEqual({ pending: [], orphans: [] });
  });
});

describe('finishUnfinishedDeletions', () => {
  it('finishes locked accounts and removes orphans, leaving active accounts intact', async () => {
    const active = await insertUser('active', 'active@example.test');
    const locked = await insertUser('pending_deletion', 'locked@example.test');
    const gone = new ObjectId();
    await seedRecords(active);
    await seedRecords(locked);
    await seedRecords(gone);

    const result = await finishUnfinishedDeletions(db, await findUnfinishedDeletions(db));

    expect(result.failed).toEqual([]);
    expect(result.finished.sort()).toEqual([locked.toHexString(), gone.toHexString()].sort());
    expect(await remainingRecords(db, locked)).toEqual({});
    expect(await remainingRecords(db, gone)).toEqual({});
    expect(await getCollections(db).users.countDocuments({ _id: locked })).toBe(0);
    expect(await remainingRecords(db, active)).toEqual({
      users: 1,
      refreshTokens: 1,
      foodScans: 1,
      aiRequests: 1,
      foods: 1,
    });
    expect(await getCollections(db).users.findOne({ _id: active })).toMatchObject({
      status: 'active',
    });
    expect(await findUnfinishedDeletions(db)).toEqual({ pending: [], orphans: [] });
  });

  it('refuses an account that became active after the report, and reports it as failed', async () => {
    const userId = await insertUser('pending_deletion', 'back@example.test');
    await seedRecords(userId);
    const report = await findUnfinishedDeletions(db);
    await getCollections(db).users.updateOne({ _id: userId }, { $set: { status: 'active' } });

    const result = await finishUnfinishedDeletions(db, report);

    expect(result).toEqual({
      finished: [],
      failed: [{ userId: userId.toHexString(), remaining: {} }],
    });
    expect(await remainingRecords(db, userId)).toEqual({
      users: 1,
      refreshTokens: 1,
      foodScans: 1,
      aiRequests: 1,
      foods: 1,
    });
  });

  it('is idempotent: a second run has nothing to do', async () => {
    await seedRecords(await insertUser('pending_deletion', 'locked@example.test'));
    await finishUnfinishedDeletions(db, await findUnfinishedDeletions(db));
    const again = await finishUnfinishedDeletions(db, await findUnfinishedDeletions(db));
    expect(again).toEqual({ finished: [], failed: [] });
  });
});

describe('parsePurgeArgs', () => {
  it('reports by default', () => {
    expect(parsePurgeArgs([], 'fito_test')).toEqual({ mode: 'report' });
  });

  it('applies only with --confirm-db naming the configured database', () => {
    expect(parsePurgeArgs(['--apply', '--confirm-db=fito_test'], 'fito_test')).toEqual({
      mode: 'apply',
    });
    expect(parsePurgeArgs(['--apply'], 'fito_test').mode).toBe('error');
    expect(parsePurgeArgs(['--apply', '--confirm-db=fito'], 'fito_test').mode).toBe('error');
    expect(parsePurgeArgs(['--apply', '--confirm-db='], 'fito_test').mode).toBe('error');
  });

  it('rejects unknown options, so a typo never falls through to a default', () => {
    expect(parsePurgeArgs(['--aply'], 'fito_test')).toEqual({
      mode: 'error',
      message: 'Unknown option: --aply',
    });
    expect(parsePurgeArgs(['--confirm-db=fito_test'], 'fito_test')).toEqual({ mode: 'report' });
  });
});
