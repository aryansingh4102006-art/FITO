/**
 * Operator maintenance for account deletion (scripts/accounts-purge.ts):
 * - accounts left locked (status pending_deletion) by a deletion that could not finish;
 * - orphaned records: records whose owner account no longer exists (e.g. a write that landed
 *   after its account was gone and was not caught by the write guard).
 *
 * Reporting never changes anything. Finishing uses the same purge as the app, which refuses any
 * active account, so an account that exists and is in use is never touched.
 *
 * Runs under Node type stripping: relative imports use `.ts`.
 */
import { ObjectId, type Db } from 'mongodb';
import { getCollections } from '../../db/collections.ts';
import {
  ACCOUNT_DATA,
  OWNED_COLLECTIONS,
  purgeAccount,
  remainingRecords,
  type RecordCounts,
} from './purge.ts';

export interface UnfinishedDeletions {
  /** Locked accounts whose deletion has not finished. */
  pending: { userId: string; requestedAt: string | null; remaining: RecordCounts }[];
  /** Owner ids with records but no account, and how many records each collection holds. */
  orphans: { userId: string; records: RecordCounts }[];
}

/** Read-only: finds deletions to finish. Prints nothing and changes nothing. */
export async function findUnfinishedDeletions(db: Db): Promise<UnfinishedDeletions> {
  const { users } = getCollections(db);
  const locked = await users
    .find({ status: 'pending_deletion' }, { projection: { _id: 1, deletionRequestedAt: 1 } })
    .sort({ deletionRequestedAt: 1 })
    .toArray();
  const pending = [];
  for (const user of locked)
    pending.push({
      userId: user._id.toHexString(),
      requestedAt: user.deletionRequestedAt?.toISOString() ?? null,
      remaining: await remainingRecords(db, user._id),
    });

  const orphans = new Map<string, RecordCounts>();
  for (const key of OWNED_COLLECTIONS) {
    const field = ACCOUNT_DATA[key].field;
    const groups = await db
      .collection(getCollections(db)[key].collectionName)
      .aggregate<{ _id: ObjectId; n: number }>([
        { $match: { [field]: { $type: 'objectId' } } },
        { $group: { _id: `$${field}`, n: { $sum: 1 } } },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'owner' } },
        { $match: { owner: { $size: 0 } } },
        { $project: { n: 1 } },
      ])
      .toArray();
    for (const { _id, n } of groups) {
      const id = _id.toHexString();
      orphans.set(id, { ...orphans.get(id), [key]: n });
    }
  }
  return {
    pending,
    orphans: [...orphans].map(([userId, records]) => ({ userId, records })),
  };
}

export interface FinishResult {
  finished: string[];
  failed: { userId: string; remaining: RecordCounts }[];
}

/** Finishes every reported deletion with the app's purge. */
export async function finishUnfinishedDeletions(
  db: Db,
  report: UnfinishedDeletions,
): Promise<FinishResult> {
  const result: FinishResult = { finished: [], failed: [] };
  const ids = [...report.pending.map((p) => p.userId), ...report.orphans.map((o) => o.userId)];
  for (const userId of new Set(ids)) {
    // purgeAccount re-checks the account: a locked one or none at all. An account that became
    // active again in between is refused (AccountStillActiveError) and reported as failed.
    try {
      const outcome = await purgeAccount(db, new ObjectId(userId));
      if (outcome.complete) result.finished.push(userId);
      else result.failed.push({ userId, remaining: outcome.remaining });
    } catch {
      result.failed.push({ userId, remaining: {} });
    }
  }
  return result;
}

export type PurgeCommand =
  { mode: 'report' } | { mode: 'apply' } | { mode: 'error'; message: string };

/**
 * Command-line options. Reports by default. `--apply` also needs `--confirm-db=<name>` equal to the
 * configured database, so nothing is deleted from a database the operator did not name.
 */
export function parsePurgeArgs(argv: readonly string[], dbName: string): PurgeCommand {
  const unknown = argv.filter((a) => a !== '--apply' && !a.startsWith('--confirm-db='));
  if (unknown.length) return { mode: 'error', message: `Unknown option: ${unknown.join(' ')}` };
  if (!argv.includes('--apply')) return { mode: 'report' };
  const confirm = argv.find((a) => a.startsWith('--confirm-db='))?.slice('--confirm-db='.length);
  if (!confirm)
    return {
      mode: 'error',
      message: `--apply deletes data. Add --confirm-db=${dbName} to confirm the database.`,
    };
  if (confirm !== dbName)
    return {
      mode: 'error',
      message: `--confirm-db names "${confirm}", but the configured database is "${dbName}".`,
    };
  return { mode: 'apply' };
}
