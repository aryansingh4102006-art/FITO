/**
 * Sessions repository. A session is a refresh-token family: each refresh rotates the token and
 * links the old one to its replacement. Presenting a replaced token again is reuse, which means
 * the token was copied, so the whole family is revoked (security requirement S4).
 */
import { randomUUID } from 'node:crypto';
import type { DeviceInfo } from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { hashRefreshToken, newRefreshToken, REFRESH_TOKEN_TTL_SECONDS } from '@/server/auth/tokens';
import { getCollections, type RefreshTokenDoc } from '@/server/db/collections';

export interface IssuedRefreshToken {
  token: string;
  sessionId: string;
  expiresAt: Date;
}

function expiry(now: Date): Date {
  return new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
}

/** Starts a new session (token family) for a user. */
export async function createSession(
  db: Db,
  userId: ObjectId,
  device: DeviceInfo | undefined,
  now: Date,
): Promise<IssuedRefreshToken> {
  const { token, hash } = newRefreshToken();
  const sessionId = randomUUID();
  const expiresAt = expiry(now);
  await getCollections(db).refreshTokens.insertOne({
    _id: new ObjectId(),
    userId,
    tokenHash: hash,
    familyId: sessionId,
    ...(device ? { device } : {}),
    expiresAt,
    createdAt: now,
  });
  return { token, sessionId, expiresAt };
}

export type RotationResult =
  | { status: 'rotated'; userId: ObjectId; issued: IssuedRefreshToken }
  | { status: 'invalid' }
  | { status: 'reused'; userId: ObjectId };

/**
 * Exchanges a refresh token for a new one in the same family.
 * The new token is written first, then the old one is claimed with a compare-and-set, so two
 * parallel refreshes with the same token cannot both succeed: the loser is treated as reuse.
 */
export async function rotateRefreshToken(
  db: Db,
  rawToken: string,
  now: Date,
): Promise<RotationResult> {
  const { refreshTokens } = getCollections(db);
  const current = await refreshTokens.findOne({ tokenHash: hashRefreshToken(rawToken) });

  if (!current || current.revokedAt || current.expiresAt <= now) return { status: 'invalid' };
  if (current.replacedBy) {
    await revokeSession(db, current.userId, current.familyId, now);
    return { status: 'reused', userId: current.userId };
  }

  const { token, hash } = newRefreshToken();
  const next: RefreshTokenDoc = {
    _id: new ObjectId(),
    userId: current.userId,
    tokenHash: hash,
    familyId: current.familyId,
    ...(current.device ? { device: current.device } : {}),
    expiresAt: expiry(now),
    createdAt: now,
  };
  await refreshTokens.insertOne(next);

  const claimed = await refreshTokens.updateOne(
    { _id: current._id, replacedBy: { $exists: false }, revokedAt: { $exists: false } },
    { $set: { replacedBy: next._id } },
  );
  if (claimed.modifiedCount !== 1) {
    // A parallel request rotated (or revoked) this token first. Same treatment as reuse.
    await refreshTokens.deleteOne({ _id: next._id });
    await revokeSession(db, current.userId, current.familyId, now);
    return { status: 'reused', userId: current.userId };
  }

  return {
    status: 'rotated',
    userId: current.userId,
    issued: { token, sessionId: current.familyId, expiresAt: next.expiresAt },
  };
}

/** Revokes every token of one session. Idempotent. */
export async function revokeSession(
  db: Db,
  userId: ObjectId,
  sessionId: string,
  now: Date,
): Promise<void> {
  await getCollections(db).refreshTokens.updateMany(
    { userId, familyId: sessionId, revokedAt: { $exists: false } },
    { $set: { revokedAt: now } },
  );
}

/** Revokes every session of a user, e.g. after a password reset. */
export async function revokeAllSessions(db: Db, userId: ObjectId, now: Date): Promise<void> {
  await getCollections(db).refreshTokens.updateMany(
    { userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: now } },
  );
}

/** Finds the session a refresh token belongs to, for logout. Null if the token is unknown. */
export async function findSessionByToken(
  db: Db,
  rawToken: string,
): Promise<{ userId: ObjectId; sessionId: string } | null> {
  const doc = await getCollections(db).refreshTokens.findOne(
    { tokenHash: hashRefreshToken(rawToken) },
    { projection: { userId: 1, familyId: 1 } },
  );
  return doc ? { userId: doc.userId, sessionId: doc.familyId } : null;
}

/**
 * True while a session can still be refreshed: it has a current (not replaced, not revoked,
 * unexpired) token. Access tokens of a session that is not active are rejected.
 */
export async function isSessionActive(
  db: Db,
  userId: ObjectId,
  sessionId: string,
  now: Date,
): Promise<boolean> {
  const live = await getCollections(db).refreshTokens.findOne(
    {
      userId,
      familyId: sessionId,
      replacedBy: { $exists: false },
      revokedAt: { $exists: false },
      expiresAt: { $gt: now },
    },
    { projection: { _id: 1 } },
  );
  return live !== null;
}
