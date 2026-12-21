import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { resetEnvCache } from '@/server/config/env';
import { closeMongoClient } from '@/server/db/client';
import { setDeferred } from '@/server/http/defer';
import { setLogger } from '@/server/log/logger';
import { setMailer } from '@/server/mail/mailer';

const MANAGED_KEYS = [
  'MONGODB_URI',
  'MONGODB_DB_NAME',
  'LOG_LEVEL',
  'JWT_PRIVATE_KEY',
  'AUTH_CODE_SECRET',
  'SMTP_URL',
  'EMAIL_FROM',
  'TRUST_PROXY',
  'GEMINI_API_KEY',
  'GEMINI_MODEL_FOOD_SCAN',
  'MEDIA_ENCRYPTION_KEY',
] as const;
type ManagedKey = (typeof MANAGED_KEYS)[number];

/**
 * Sets server environment variables for one test and resets every cache that depends on them
 * (parsed env, root logger, mailer, deferred tasks, Mongo client). `undefined` removes a variable.
 */
export async function useServerEnv(
  vars: Partial<Record<ManagedKey, string | undefined>>,
): Promise<void> {
  await closeMongoClient();
  for (const key of MANAGED_KEYS) delete process.env[key];
  for (const [key, value] of Object.entries(vars)) {
    if (value !== undefined) process.env[key] = value;
  }
  resetEnvCache();
  setLogger(undefined);
  setMailer(undefined);
  setDeferred(undefined);
}

/** Fresh auth secrets, in the format `npm run auth:keys` prints. */
export function generateAuthKeys(): { JWT_PRIVATE_KEY: string; AUTH_CODE_SECRET: string } {
  const { privateKey } = generateKeyPairSync('ed25519');
  return {
    JWT_PRIVATE_KEY: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    AUTH_CODE_SECRET: randomBytes(32).toString('base64'),
  };
}

/** Starts an in-memory MongoDB (mongodb-memory-server) for a test file. */
export async function startMemoryMongo(): Promise<{ uri: string; stop: () => Promise<void> }> {
  // 16 test files each start their own mongod in parallel; on a busy machine the default 10 s
  // launch limit is too tight. The suites' own beforeAll hooks allow 120 s.
  const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  return {
    uri: server.getUri(),
    stop: async () => {
      await closeMongoClient();
      await server.stop();
    },
  };
}
