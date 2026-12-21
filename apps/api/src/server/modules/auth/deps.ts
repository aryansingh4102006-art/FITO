import type { KeyObject } from 'node:crypto';
import type { Db } from 'mongodb';
import { getEnv } from '@/server/config/env';
import { DatabaseNotConfiguredError, getDb } from '@/server/db/client';
import { AppError } from '@/server/http/errors';

export interface AuthDeps {
  db: Db;
  jwtPrivateKey: KeyObject;
  codeSecret: Buffer;
  trustProxy: boolean;
}

/**
 * Everything the auth service needs. Throws SERVICE_UNAVAILABLE (503) when the database or the
 * auth keys are not configured, so a development server without them still runs and says why.
 */
export async function getAuthDeps(): Promise<AuthDeps> {
  const env = getEnv();
  if (!env.mongo) {
    throw new AppError(
      'SERVICE_UNAVAILABLE',
      'Accounts are not available: no database is configured.',
    );
  }
  if (!env.auth) {
    throw new AppError(
      'SERVICE_UNAVAILABLE',
      'Accounts are not available: auth keys are not configured.',
    );
  }
  try {
    return {
      db: await getDb(),
      jwtPrivateKey: env.auth.jwtPrivateKey,
      codeSecret: env.auth.codeSecret,
      trustProxy: env.trustProxy,
    };
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Accounts are not available: no database is configured.',
      );
    }
    // A connection failure: report it as temporarily unavailable, without driver details.
    throw new AppError(
      'SERVICE_UNAVAILABLE',
      'Accounts are temporarily unavailable. Try again shortly.',
    );
  }
}
