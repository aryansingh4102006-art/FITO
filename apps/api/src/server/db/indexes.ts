/**
 * Every MongoDB index, declared in code (DATABASE_SCHEMA.md, "Index management").
 * Applied by `npm run db:indexes --workspace @fito/api` as a deploy step. createIndexes is
 * idempotent, so re-running it is safe. There are no manual index edits in the Atlas UI.
 *
 * Runs under Node type stripping (scripts/db-indexes.ts): relative imports use `.ts`.
 */
import type { Db, IndexDescription } from 'mongodb';
import { COLLECTIONS, type CollectionName } from './collections.ts';
import { IndexApplyError } from './describe-error.ts';

/** Explicit names keep index identity stable when options are reviewed in code. */
export const INDEXES: Record<CollectionName, IndexDescription[]> = {
  [COLLECTIONS.users]: [
    { key: { email: 1 }, name: 'email_unique', unique: true },
    { key: { status: 1, deletionRequestedAt: 1 }, name: 'status_deletionRequestedAt' },
    // The `authProviders.provider + providerUserId` unique index from DATABASE_SCHEMA.md is
    // added with Google sign-in (Phase 1b). As documented it would reject a second
    // password-only user, because every password entry indexes as ('password', null).
  ],
  [COLLECTIONS.refreshTokens]: [
    { key: { tokenHash: 1 }, name: 'tokenHash_unique', unique: true },
    { key: { userId: 1, familyId: 1 }, name: 'userId_familyId' },
    // TTL: MongoDB deletes each token document once `expiresAt` has passed.
    { key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 },
  ],
  [COLLECTIONS.authCodes]: [
    // One live code per user and purpose: issuing a new code replaces the old one.
    { key: { userId: 1, purpose: 1 }, name: 'userId_purpose_unique', unique: true },
    { key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 },
  ],
  [COLLECTIONS.rateLimits]: [
    { key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 },
  ],
  [COLLECTIONS.nutritionTargets]: [
    // Serves "active target" (newest effectiveFrom <= today) and keeps one document per day.
    { key: { userId: 1, effectiveFrom: -1 }, name: 'userId_effectiveFrom_unique', unique: true },
  ],
  [COLLECTIONS.bodyMeasurements]: [
    { key: { userId: 1, measuredAt: -1 }, name: 'userId_measuredAt' },
    // Measurement history (newest day first) and one day's entry when merging.
    { key: { userId: 1, localDate: -1, measuredAt: -1 }, name: 'userId_localDate_measuredAt' },
  ],
  [COLLECTIONS.foodScans]: [
    { key: { userId: 1, createdAt: -1 }, name: 'userId_createdAt' },
    // Unconfirmed drafts expire; confirmation removes `expiresAt`, so those are kept.
    { key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 },
  ],
  [COLLECTIONS.foodLogEntries]: [
    // A day's diary, in the order it was logged.
    { key: { userId: 1, localDate: -1, loggedAt: 1 }, name: 'userId_localDate_loggedAt' },
    // Recently and frequently logged foods: newest manual entries that name a food.
    {
      key: { userId: 1, loggedAt: -1 },
      name: 'userId_loggedAt_withFood',
      partialFilterExpression: { foodRef: { $exists: true } },
    },
  ],
  [COLLECTIONS.foods]: [
    // A user's custom foods by name; every query filters on ownerId.
    { key: { ownerId: 1, name: 1 }, name: 'ownerId_name' },
  ],
  [COLLECTIONS.foodFavourites]: [
    // One favourite per user and food; also serves the user's list.
    {
      key: { userId: 1, 'foodRef.source': 1, 'foodRef.id': 1 },
      name: 'userId_foodRef_unique',
      unique: true,
    },
    { key: { userId: 1, createdAt: -1 }, name: 'userId_createdAt' },
  ],
  [COLLECTIONS.aiRequests]: [
    { key: { userId: 1, feature: 1, createdAt: -1 }, name: 'userId_feature_createdAt' },
    // Audit metadata is kept for 180 days.
    { key: { createdAt: 1 }, name: 'createdAt_ttl', expireAfterSeconds: 180 * 24 * 60 * 60 },
  ],
  [COLLECTIONS.workoutPlans]: [
    { key: { userId: 1, status: 1, updatedAt: -1 }, name: 'userId_status_updatedAt' },
    // Only one active plan per user.
    {
      key: { userId: 1 },
      name: 'userId_active_unique',
      unique: true,
      partialFilterExpression: { status: 'active' },
    },
  ],
  [COLLECTIONS.workoutSessions]: [
    // History, newest first, and this week's sessions.
    { key: { userId: 1, startedAt: -1 }, name: 'userId_startedAt' },
    // Per-exercise progress and last performance.
    {
      key: { userId: 1, 'exercises.exerciseId': 1, startedAt: -1 },
      name: 'userId_exerciseId_startedAt',
    },
    // A retried upload of the same workout cannot create a second session.
    { key: { userId: 1, clientId: 1 }, name: 'userId_clientId_unique', unique: true },
  ],
  [COLLECTIONS.exerciseRecords]: [
    { key: { userId: 1, exerciseId: 1 }, name: 'userId_exerciseId_unique', unique: true },
  ],
  [COLLECTIONS.progressPhotos]: [
    // Timeline, newest day first, overall and per pose.
    { key: { userId: 1, localDate: -1, _id: -1 }, name: 'userId_localDate' },
    { key: { userId: 1, pose: 1, localDate: -1, _id: -1 }, name: 'userId_pose_localDate' },
  ],
  [COLLECTIONS.mediaObjects]: [{ key: { userId: 1, createdAt: -1 }, name: 'userId_createdAt' }],
  [COLLECTIONS.bodyScans]: [
    // One analysis per request id: a retried or doubled request finds the first one.
    { key: { userId: 1, requestId: 1 }, name: 'userId_requestId_unique', unique: true },
    // Saved history, newest first.
    { key: { userId: 1, status: 1, _id: -1 }, name: 'userId_status_id' },
    // Drafts and stuck placeholders expire; saving removes `expiresAt`.
    { key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 },
  ],
  [COLLECTIONS.accountDeletionReceipts]: [
    // Status lookups go by hash; one document per receipt.
    { key: { receiptHash: 1 }, name: 'receiptHash_unique', unique: true },
    // TTL: removed 30 days after the deletion was requested (expiresAt is set to that time).
    { key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 },
  ],
};

export interface AppliedIndexes {
  collection: CollectionName;
  indexes: string[];
}

/** Creates every declared index. Returns the index names per collection. */
export async function ensureIndexes(db: Db): Promise<AppliedIndexes[]> {
  const applied: AppliedIndexes[] = [];
  for (const [collection, indexes] of Object.entries(INDEXES) as [
    CollectionName,
    IndexDescription[],
  ][]) {
    if (indexes.length === 0) continue;
    try {
      const names = await db.collection(collection).createIndexes(indexes);
      applied.push({ collection, indexes: names });
    } catch (error) {
      // Say which collection failed; the driver error alone does not.
      throw new IndexApplyError(
        collection,
        indexes.map((index) => index.name ?? JSON.stringify(index.key)),
        error,
      );
    }
  }
  return applied;
}
