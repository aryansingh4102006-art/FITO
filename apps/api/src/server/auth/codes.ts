/**
 * One-time 6-digit codes for email verification and password reset.
 *
 * A 6-digit code has only a million values, so three things protect it:
 * - it lives 15 minutes and allows 5 guesses, then it is deleted;
 * - it is stored as an HMAC with AUTH_CODE_SECRET, so a database leak alone does not reveal it;
 * - each check is counted atomically before comparing, so parallel guesses cannot exceed the limit.
 */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { Db, ObjectId } from 'mongodb';
import { getCollections, type AuthCodePurpose } from '@/server/db/collections';

export const CODE_TTL_SECONDS = 15 * 60;
export const MAX_CODE_ATTEMPTS = 5;

function codeHash(
  secret: Buffer,
  userId: ObjectId,
  purpose: AuthCodePurpose,
  code: string,
): string {
  // Binding user and purpose stops a code for one account or flow from matching another.
  return createHmac('sha256', secret)
    .update(`${purpose}:${userId.toHexString()}:${code}`)
    .digest('hex');
}

/** Creates a new code, replacing any live code for the same user and purpose. Returns the code. */
export async function issueCode(
  db: Db,
  secret: Buffer,
  userId: ObjectId,
  purpose: AuthCodePurpose,
  now: Date = new Date(),
): Promise<string> {
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  await getCollections(db).authCodes.findOneAndReplace(
    { userId, purpose },
    {
      userId,
      purpose,
      codeHash: codeHash(secret, userId, purpose, code),
      attempts: 0,
      expiresAt: new Date(now.getTime() + CODE_TTL_SECONDS * 1000),
      createdAt: now,
    },
    { upsert: true },
  );
  return code;
}

/**
 * Checks and consumes a code. True only for the right, unexpired, unused code.
 * A wrong guess uses up one of the attempts. A correct code can be used once.
 */
export async function consumeCode(
  db: Db,
  secret: Buffer,
  userId: ObjectId,
  purpose: AuthCodePurpose,
  code: string,
  now: Date = new Date(),
): Promise<boolean> {
  const { authCodes } = getCollections(db);

  // Count the attempt first. A document is returned only while attempts remain.
  const doc = await authCodes.findOneAndUpdate(
    { userId, purpose, attempts: { $lt: MAX_CODE_ATTEMPTS }, expiresAt: { $gt: now } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  );
  if (!doc) return false;

  const expected = Buffer.from(doc.codeHash, 'hex');
  const actual = Buffer.from(codeHash(secret, userId, purpose, code), 'hex');
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);

  if (!matches) {
    if (doc.attempts >= MAX_CODE_ATTEMPTS) await authCodes.deleteOne({ _id: doc._id });
    return false;
  }
  // Delete by ID and hash: if a parallel request already used the code, nothing is deleted here.
  const deleted = await authCodes.deleteOne({ _id: doc._id, codeHash: doc.codeHash });
  return deleted.deletedCount === 1;
}
