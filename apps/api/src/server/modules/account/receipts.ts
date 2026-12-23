/**
 * Deletion receipts: how a phone learns how a deletion it asked for turned out, after the
 * account's sessions (and later the account) are gone.
 *
 * The phone makes a random 256-bit receipt, keeps it in its secure storage and sends it with
 * POST /api/v1/me/delete. The server keeps only its SHA-256 hash with the account id, for 30 days.
 * POST /api/v1/account-deletions/status answers `deleted`, `pending` or `not_found` for it.
 *
 * A receipt grants no access, and the answer names no account. A raw receipt is never stored or
 * logged. Guessing one is hopeless (2^256), and the status check is rate-limited anyway.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { DeletionStatusResponse } from '@fito/shared';
import { MongoServerError, type Db, type ObjectId } from 'mongodb';
import { getCollections } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { ACCOUNT_DATA } from './purge';

const MINUTE = 60;

export const RECEIPT_LIMITS = {
  /** Per caller IP, when it can be trusted (TRUST_PROXY). */
  statusIp: { name: 'deletion-status:ip', limit: 30, windowSeconds: 15 * MINUTE },
  /** Per receipt: applies even when the IP is unknown. A phone asks once per app launch. */
  statusReceipt: { name: 'deletion-status:receipt', limit: 10, windowSeconds: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

/** How long a receipt is kept after the deletion request. The TTL index enforces it. */
export const RECEIPT_RETENTION_DAYS = ACCOUNT_DATA.accountDeletionReceipts.retentionDays;
const RETENTION_MS = RECEIPT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const RECEIPT_MESSAGES = {
  unusable: 'This deletion receipt cannot be used. Update the app and try again.',
} as const;

/** SHA-256 of the receipt, hex. The only form the server keeps. */
export function hashReceipt(receipt: string): string {
  return createHash('sha256').update(receipt, 'utf8').digest('hex');
}

/**
 * Records the receipt for this account before its deletion starts. Sending the same receipt again
 * (a retry) keeps one document and restarts its 30 days. A receipt already bound to another
 * account is refused, so a receipt always answers for the account that sent it.
 */
export async function recordReceipt(
  db: Db,
  userId: ObjectId,
  receipt: string,
  now: Date,
): Promise<void> {
  const receiptHash = hashReceipt(receipt);
  try {
    await getCollections(db).accountDeletionReceipts.updateOne(
      { receiptHash, userId },
      {
        $setOnInsert: { receiptHash, userId, createdAt: now },
        $set: { expiresAt: new Date(now.getTime() + RETENTION_MS) },
      },
      { upsert: true },
    );
  } catch (error) {
    // The unique hash index: this receipt belongs to another account. Nothing was changed.
    if (error instanceof MongoServerError && error.code === 11000)
      throw new AppError('VALIDATION_ERROR', RECEIPT_MESSAGES.unusable);
    throw error;
  }
}

/** Same length, constant time. Both are SHA-256 hex digests. */
function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y);
}

/**
 * The outcome of the deletion this receipt was sent with. Only `deleted` confirms anything:
 * the account was locked for deletion (a receipt is recorded only after the password check) and
 * its document is gone now, which purgeAccount does only once every other record is verified gone.
 */
export async function deletionStatus(
  db: Db,
  receipt: string,
  ctx: { ip: string | null; now?: Date },
): Promise<DeletionStatusResponse['status']> {
  const now = ctx.now ?? new Date();
  const receiptHash = hashReceipt(receipt);
  if (ctx.ip) await enforceRateLimit(db, RECEIPT_LIMITS.statusIp, ctx.ip, now);
  // The limiter hashes its subject again, so the counter cannot be linked back to the receipt.
  await enforceRateLimit(db, RECEIPT_LIMITS.statusReceipt, receiptHash, now);

  const { accountDeletionReceipts, users } = getCollections(db);
  // Expired documents are ignored even before the TTL monitor (which runs about once a minute)
  // removes them.
  const record = await accountDeletionReceipts.findOne(
    { receiptHash, expiresAt: { $gt: now } },
    { projection: { receiptHash: 1, userId: 1 } },
  );
  if (!record || !sameHash(record.receiptHash, receiptHash)) return 'not_found';

  const account = await users.findOne({ _id: record.userId }, { projection: { status: 1 } });
  if (!account) return 'deleted';
  if (account.status === 'pending_deletion') return 'pending';
  // Active (the request stopped before the account was locked) or disabled: no deletion is under
  // way, and nothing more is said about the account.
  return 'not_found';
}
