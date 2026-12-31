/**
 * Account deletion requested by the user (POST /api/v1/me/delete), and the safeguards around it.
 *
 * Order: check the password → record the deletion receipt, if the app sent one (receipts.ts) →
 * lock the account (status pending_deletion) → revoke every session
 * (access ends at once) → purge and verify. Success is reported only when nothing is left. If the
 * purge cannot finish, the account stays locked and the deletion is finished later: on the next
 * sign-in with the right password, on a sign-up with the same email, by the write guard below, or
 * by `npm run accounts:purge`.
 */
import type { DeleteAccountRequest } from '@fito/shared';
import type { Db, ObjectId } from 'mongodb';
import { burnPasswordCheck, verifyPassword } from '@/server/auth/password';
import { getCollections, type UserDoc } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import type { Logger } from '@/server/log/logger';
import { revokeAllSessions } from '@/server/modules/auth/sessions';
import { purgeAccount, type PurgeResult } from './purge';
import { recordReceipt } from './receipts';

export const ACCOUNT_LIMITS = {
  /** Password attempts for deletion, per account. The same scale as sign-in. */
  deleteUser: { name: 'account-delete:user', limit: 5, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

export const DELETE_MESSAGES = {
  wrongPassword: 'That password is incorrect.',
  noPassword: 'This account has no password, so it cannot be deleted from the app yet.',
  notAllowed: 'This account cannot be deleted from the app.',
  incomplete:
    "We couldn't finish deleting your account. It is locked and can no longer be used. " +
    'Sign in again later to finish deleting it.',
  deleted: 'This account has been deleted.',
  stillDeleting: 'This account is still being deleted. Try again in a few minutes.',
} as const;

function logResult(log: Logger, userId: ObjectId, result: PurgeResult, trigger: string) {
  // The account id and collection counts only: never the email or any profile value.
  if (result.complete)
    log.info('account deleted', {
      userId: userId.toHexString(),
      trigger,
      attempts: result.attempts,
      deleted: result.deleted,
    });
  else
    log.error('account deletion incomplete', {
      userId: userId.toHexString(),
      trigger,
      attempts: result.attempts,
      remaining: result.remaining,
    });
}

/**
 * Deletes the signed-in account after checking its password again. Throws AppError; returns only
 * once every record of the account is verified gone.
 */
export async function deleteAccount(
  db: Db,
  userId: ObjectId,
  input: DeleteAccountRequest,
  log: Logger,
  now = new Date(),
): Promise<void> {
  await enforceRateLimit(db, ACCOUNT_LIMITS.deleteUser, userId.toHexString(), now);
  const { users } = getCollections(db);
  const user = await users.findOne({ _id: userId });
  if (!user) throw new AppError('UNAUTHENTICATED', 'Your session has ended. Sign in again.');

  if (!user.passwordHash) {
    await burnPasswordCheck(input.password);
    throw new AppError('FORBIDDEN', DELETE_MESSAGES.noPassword);
  }
  // 403, not 401: the session is fine. A 401 would make the app refresh and sign out.
  if (!(await verifyPassword(user.passwordHash, input.password)))
    throw new AppError('FORBIDDEN', DELETE_MESSAGES.wrongPassword);
  // A disabled account is kept as it is (an administrative state, not the user's to undo).
  if (user.status === 'disabled') throw new AppError('FORBIDDEN', DELETE_MESSAGES.notAllowed);

  // Before the lock: if it cannot be recorded, nothing has changed and the app hears an error.
  // Never logged: the receipt is the app's proof of this request.
  if (input.receipt) await recordReceipt(db, userId, input.receipt, now);

  // Lock first: from here sign-in, refresh and every service refuse the account. A retry of a
  // deletion that already started keeps the first request time.
  await users.updateOne(
    { _id: userId, status: { $in: ['active', 'pending_deletion'] } },
    {
      $set: {
        status: 'pending_deletion',
        deletionRequestedAt: user.deletionRequestedAt ?? now,
        updatedAt: now,
      },
    },
  );
  await revokeAllSessions(db, userId, now);
  log.info('account deletion requested', { userId: userId.toHexString() });

  const result = await purgeAccount(db, userId);
  logResult(log, userId, result, 'request');
  if (!result.complete) throw new AppError('SERVICE_UNAVAILABLE', DELETE_MESSAGES.incomplete);
}

/**
 * Finishes a deletion that could not complete earlier. For a locked (pending_deletion) account
 * only; true when nothing of it is left.
 */
export async function finishPendingDeletion(
  db: Db,
  user: Pick<UserDoc, '_id' | 'status'>,
  log: Logger,
  trigger: string,
): Promise<boolean> {
  if (user.status !== 'pending_deletion') return false;
  const result = await purgeAccount(db, user._id);
  logResult(log, user._id, result, trigger);
  return result.complete;
}

/**
 * Runs after every signed-in write. A request that was already past authentication when its
 * account was deleted can still insert records (an AI scan waits many seconds for Gemini). If the
 * account is no longer active, the same purge removes whatever such a request left behind.
 */
export async function cleanUpAfterWrite(db: Db, userId: ObjectId, log: Logger): Promise<void> {
  const user = await getCollections(db).users.findOne(
    { _id: userId },
    { projection: { status: 1 } },
  );
  if (user && user.status !== 'pending_deletion') return; // active or disabled: nothing to do
  const result = await purgeAccount(db, userId);
  const cleaned = result.complete ? Object.keys(result.deleted).length > 0 : true;
  if (cleaned) logResult(log, userId, result, 'late write');
}
