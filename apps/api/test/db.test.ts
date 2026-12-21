import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeMongoClient, getDb, getMongoClient, pingDatabase } from '@/server/db/client';
import { COLLECTIONS, getCollections, type UserDoc } from '@/server/db/collections';
import { ensureIndexes, INDEXES } from '@/server/db/indexes';
import { startMemoryMongo, useServerEnv } from './helpers/env';

const run = promisify(execFile);
const API_DIR = fileURLToPath(new URL('..', import.meta.url));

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
});

function newUser(email: string): UserDoc {
  const now = new Date();
  return {
    _id: new ObjectId(),
    email,
    authProviders: [{ provider: 'password' }],
    status: 'active',
    preferences: {
      units: 'metric',
      weekStartsOn: 1,
      notifications: { workoutReminders: true, mealReminders: false },
    },
    consents: { terms: { at: now, version: '2026-12' } },
    createdAt: now,
    updatedAt: now,
  };
}

describe('MongoDB client', () => {
  it('uses the per-environment database and reuses one client', async () => {
    expect(db.databaseName).toBe('fito_test');
    expect(await getMongoClient()).toBe(await getMongoClient());
  });

  it('honours MONGODB_DB_NAME', async () => {
    await useServerEnv({ MONGODB_URI: mongo.uri, MONGODB_DB_NAME: 'fito_custom' });
    expect((await getDb()).databaseName).toBe('fito_custom');
  });

  it('reports ok, not_configured and unavailable without throwing', async () => {
    expect(await pingDatabase()).toBe('ok');

    await useServerEnv({});
    expect(await pingDatabase()).toBe('not_configured');
    await expect(getDb()).rejects.toThrow('MONGODB_URI is not set');

    // Nothing listens on port 1: the ping gives up after its own short timeout.
    await useServerEnv({ MONGODB_URI: 'mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=500' });
    expect(await pingDatabase(1_000)).toBe('unavailable');
    await closeMongoClient();
  });

  it('retries after a failed connection instead of caching the failure', async () => {
    await useServerEnv({ MONGODB_URI: 'mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=300' });
    await expect(getMongoClient()).rejects.toThrow();

    process.env.MONGODB_URI = mongo.uri;
    await useServerEnv({ MONGODB_URI: mongo.uri });
    expect(await pingDatabase()).toBe('ok');
  });
});

describe('indexes', () => {
  it('creates every declared index, and is idempotent', async () => {
    const first = await ensureIndexes(db);
    const second = await ensureIndexes(db);
    expect(second).toEqual(first);

    for (const [collection, declared] of Object.entries(INDEXES)) {
      const names = (await db.collection(collection).indexes()).map((i) => i.name);
      expect(names).toEqual(expect.arrayContaining(declared.map((d) => d.name)));
    }
  });

  it('enforces unique emails', async () => {
    await ensureIndexes(db);
    const { users } = getCollections(db);
    await users.insertOne(newUser('lifter@example.com'));
    // A second password-only user must be allowed (the documented provider index would block this).
    await users.insertOne(newUser('runner@example.com'));
    await expect(users.insertOne(newUser('lifter@example.com'))).rejects.toMatchObject({
      code: 11000,
    });
  });

  it('enforces unique refresh-token hashes and expires tokens by TTL', async () => {
    await ensureIndexes(db);
    const { refreshTokens } = getCollections(db);
    const token = {
      userId: new ObjectId(),
      tokenHash: 'a'.repeat(64),
      familyId: 'fam-1',
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
    };
    await refreshTokens.insertOne({ _id: new ObjectId(), ...token });
    await expect(refreshTokens.insertOne({ _id: new ObjectId(), ...token })).rejects.toMatchObject({
      code: 11000,
    });

    const ttl = (await db.collection(COLLECTIONS.refreshTokens).indexes()).find(
      (i) => i.name === 'expiresAt_ttl',
    );
    expect(ttl).toMatchObject({ key: { expiresAt: 1 }, expireAfterSeconds: 0 });
  });

  it('applies the indexes through the deploy script (npm run db:indexes)', async () => {
    const { stdout } = await run(
      process.execPath,
      ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/db-indexes.ts'],
      {
        cwd: API_DIR,
        env: { ...process.env, MONGODB_URI: mongo.uri, MONGODB_DB_NAME: 'fito_script' },
      },
    );
    expect(stdout).toContain('Indexes applied to database "fito_script"');
    expect(stdout).toContain('users: email_unique, status_deletionRequestedAt');
    expect(stdout).not.toContain(mongo.uri);

    const names = (
      await (await getMongoClient()).db('fito_script').collection('users').indexes()
    ).map((i) => i.name);
    expect(names).toContain('email_unique');
  }, 60_000);
});
