/**
 * The process-wide MongoClient (ARCHITECTURE.md §4.1–4.2).
 *
 * The client is cached on globalThis so that Next.js hot reloads in development and warm
 * serverless invocations in production reuse one connection pool instead of opening a new one
 * per module evaluation. A failed connection attempt is not cached, so the next call retries.
 *
 * Runs under Node type stripping (scripts/db-indexes.ts): relative imports use `.ts`.
 */
import { MongoClient, type Db } from 'mongodb';
import type { DatabaseStatus } from '@fito/shared';
import { getEnv, type ServerEnv } from '../config/env.ts';

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('MONGODB_URI is not set, so the database is not available in this environment.');
    this.name = 'DatabaseNotConfiguredError';
  }
}

interface MongoCache {
  uri: string;
  client: Promise<MongoClient>;
}

const globalForMongo = globalThis as typeof globalThis & { __fitoMongo?: MongoCache };

function requireMongoConfig(env: ServerEnv): NonNullable<ServerEnv['mongo']> {
  if (!env.mongo) throw new DatabaseNotConfiguredError();
  return env.mongo;
}

/** Returns the shared, connected client. Throws DatabaseNotConfiguredError without MONGODB_URI. */
export function getMongoClient(): Promise<MongoClient> {
  const { uri } = requireMongoConfig(getEnv());
  const cache = globalForMongo.__fitoMongo;
  if (cache && cache.uri === uri) return cache.client;

  // Constructor options override the URI, so defaults apply only where the URI says nothing.
  const uriSets = (option: string) => new RegExp(`[?&]${option}=`, 'i').test(uri);
  const client = new MongoClient(uri, {
    appName: 'fito-api',
    retryWrites: true,
    ...(uriSets('maxPoolSize') ? {} : { maxPoolSize: 10 }),
    ...(uriSets('serverSelectionTimeoutMS') ? {} : { serverSelectionTimeoutMS: 5_000 }),
  })
    .connect()
    .catch((error: unknown) => {
      // Do not cache a failure: the next request should try again.
      if (globalForMongo.__fitoMongo?.client === client) globalForMongo.__fitoMongo = undefined;
      throw error;
    });

  globalForMongo.__fitoMongo = { uri, client };
  return client;
}

/** The application database for this environment (fito_dev, fito_test or MONGODB_DB_NAME). */
export async function getDb(): Promise<Db> {
  const { dbName } = requireMongoConfig(getEnv());
  return (await getMongoClient()).db(dbName);
}

/**
 * Database reachability for the health endpoint. Never throws, and never reports why a
 * ping failed: the reason can contain hostnames, which the public health response must not leak.
 */
export async function pingDatabase(timeoutMs = 2_000): Promise<DatabaseStatus> {
  if (!getEnv().mongo) return 'not_configured';

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'unavailable'>((resolve) => {
    timer = setTimeout(() => resolve('unavailable'), timeoutMs);
  });
  const ping = getDb()
    .then((db) => db.command({ ping: 1 }))
    .then((reply): DatabaseStatus => (reply.ok === 1 ? 'ok' : 'unavailable'))
    .catch((): DatabaseStatus => 'unavailable');

  try {
    return await Promise.race([ping, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Closes the shared client, e.g. at the end of a script or test file. */
export async function closeMongoClient(): Promise<void> {
  const cache = globalForMongo.__fitoMongo;
  globalForMongo.__fitoMongo = undefined;
  if (!cache) return;
  const client = await cache.client.catch(() => undefined);
  await client?.close();
}
