/**
 * Deploy step: apply every declared MongoDB index (src/server/db/indexes.ts).
 *
 *   npm run db:indexes --workspace @fito/api
 *
 * Reads MONGODB_URI and MONGODB_DB_NAME from the environment, or from apps/api/.env.local when
 * that file exists. Runs directly on Node 24 with type stripping, so no build step is needed.
 * Prints collection and index names, and on failure the MongoDB error class, code, codeName,
 * message and collection. Secrets (the connection string and its user, password and hosts,
 * JWT_PRIVATE_KEY, AUTH_CODE_SECRET, SMTP_URL) are redacted from everything printed.
 */
import { EnvValidationError, getEnv } from '../src/server/config/env.ts';
import { closeMongoClient, getDb } from '../src/server/db/client.ts';
import { formatMongoError } from '../src/server/db/describe-error.ts';
import { ensureIndexes } from '../src/server/db/indexes.ts';

async function main(): Promise<number> {
  let env;
  try {
    env = getEnv();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
  if (!env.mongo) {
    console.error('MONGODB_URI is not set. Add it to apps/api/.env.local (see .env.example).');
    return 1;
  }

  try {
    const applied = await ensureIndexes(await getDb());
    console.log(`Indexes applied to database "${env.mongo.dbName}":`);
    for (const { collection, indexes } of applied)
      console.log(`  ${collection}: ${indexes.join(', ')}`);
    return 0;
  } catch (error) {
    console.error(`Failed to apply indexes to database "${env.mongo.dbName}":`);
    console.error(formatMongoError(error));
    return 1;
  } finally {
    await closeMongoClient();
  }
}

process.exitCode = await main();
