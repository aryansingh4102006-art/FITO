/**
 * Finishes account deletions that could not complete (src/server/modules/account/maintenance.ts).
 *
 *   npm run accounts:purge --workspace @fito/api                           report only
 *   npm run accounts:purge --workspace @fito/api -- --apply --confirm-db=<name>   delete
 *
 * Reports locked accounts (status pending_deletion) and orphaned records (records whose account
 * no longer exists). Changes nothing unless --apply is given together with --confirm-db naming the
 * configured database. Active accounts are never touched. Prints account ids and record counts
 * only: no emails, no profile values, no connection string.
 *
 * Reads MONGODB_URI and MONGODB_DB_NAME from the environment, or from apps/api/.env.local when
 * that file exists (like db:indexes). Runs directly on Node 24 with type stripping.
 */
import { EnvValidationError, getEnv } from '../src/server/config/env.ts';
import { closeMongoClient, getDb } from '../src/server/db/client.ts';
import { formatMongoError } from '../src/server/db/describe-error.ts';
import {
  finishUnfinishedDeletions,
  findUnfinishedDeletions,
  parsePurgeArgs,
} from '../src/server/modules/account/maintenance.ts';

const counts = (records: Record<string, number | undefined>) =>
  Object.entries(records)
    .map(([k, n]) => `${k}=${n}`)
    .join(', ') || 'nothing';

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
  const command = parsePurgeArgs(process.argv.slice(2), env.mongo.dbName);
  if (command.mode === 'error') {
    console.error(command.message);
    return 1;
  }

  try {
    const db = await getDb();
    const report = await findUnfinishedDeletions(db);
    console.log(`Database "${env.mongo.dbName}":`);
    console.log(`  Locked accounts still being deleted: ${report.pending.length}`);
    for (const p of report.pending)
      console.log(
        `    ${p.userId} (requested ${p.requestedAt ?? 'unknown'}): ${counts(p.remaining)}`,
      );
    console.log(`  Owners with orphaned records: ${report.orphans.length}`);
    for (const o of report.orphans) console.log(`    ${o.userId}: ${counts(o.records)}`);

    if (command.mode === 'report') {
      if (report.pending.length || report.orphans.length)
        console.log(`Nothing changed. To finish: add --apply --confirm-db=${env.mongo.dbName}`);
      else console.log('Nothing to do.');
      return 0;
    }

    const result = await finishUnfinishedDeletions(db, report);
    console.log(`Finished: ${result.finished.length}. Failed: ${result.failed.length}.`);
    for (const f of result.failed) console.log(`    failed ${f.userId}: ${counts(f.remaining)}`);
    return result.failed.length ? 1 : 0;
  } catch (error) {
    console.error(`Failed on database "${env.mongo.dbName}":`);
    console.error(formatMongoError(error));
    return 1;
  } finally {
    await closeMongoClient();
  }
}

process.exitCode = await main();
