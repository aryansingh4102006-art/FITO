/**
 * Account deletion: removes every record an account owns, then the account itself, and verifies
 * that nothing is left. Idempotent: running it again after a partial failure finishes the job.
 *
 * Every collection must appear in ACCOUNT_DATA (a mapped type over COLLECTIONS), so a new
 * collection cannot be added without deciding how account deletion treats it.
 */
import type { Db, Filter, ObjectId } from 'mongodb';
// Relative `.ts` imports: scripts/accounts-purge.ts runs this file under Node type stripping.
import {
  COLLECTIONS,
  getCollections,
  type Collections,
  type FoodDoc,
} from '../../db/collections.ts';

type CollectionKey = keyof typeof COLLECTIONS;

export type AccountDataRule =
  /** Records keyed on the account's id in this field. Deleted. */
  | { kind: 'owned'; field: 'userId' | 'ownerId' }
  /** The account document itself. Deleted last, once everything else is verified gone. */
  | { kind: 'account' }
  /** Not linked to an account. Kept, with the reason. */
  | { kind: 'not_personal'; reason: string }
  /**
   * Linked to the account id but deliberately kept after the account is deleted, for a fixed
   * time (a TTL index removes it), with the reason. Never counted as remaining account data.
   */
  | { kind: 'kept_after_deletion'; field: 'userId'; retentionDays: number; reason: string };

type OwnedRule = Extract<AccountDataRule, { kind: 'owned' }>;
/**
 * Every collection is owned by an account unless it is named here. A new collection therefore
 * needs an `owned` rule (with its owner field) before the code compiles.
 */
type NotOwnedKey = 'users' | 'rateLimits' | 'accountDeletionReceipts';
type OwnedKey = Exclude<CollectionKey, NotOwnedKey>;

export const ACCOUNT_DATA: {
  readonly users: Extract<AccountDataRule, { kind: 'account' }>;
  readonly rateLimits: Extract<AccountDataRule, { kind: 'not_personal' }>;
  readonly accountDeletionReceipts: Extract<AccountDataRule, { kind: 'kept_after_deletion' }>;
} & { readonly [K in OwnedKey]: OwnedRule } = {
  users: { kind: 'account' },
  // First, so no session of the account can be refreshed while the rest is deleted. Access tokens
  // stop working too: every request checks that its session has a live refresh token.
  refreshTokens: { kind: 'owned', field: 'userId' },
  authCodes: { kind: 'owned', field: 'userId' },
  // The encrypted photo bytes live here (there is no separate object storage).
  mediaObjects: { kind: 'owned', field: 'userId' },
  progressPhotos: { kind: 'owned', field: 'userId' },
  bodyScans: { kind: 'owned', field: 'userId' },
  foodScans: { kind: 'owned', field: 'userId' },
  foodLogEntries: { kind: 'owned', field: 'userId' },
  foodFavourites: { kind: 'owned', field: 'userId' },
  foods: { kind: 'owned', field: 'ownerId' },
  aiRequests: { kind: 'owned', field: 'userId' },
  nutritionTargets: { kind: 'owned', field: 'userId' },
  bodyMeasurements: { kind: 'owned', field: 'userId' },
  workoutSessions: { kind: 'owned', field: 'userId' },
  exerciseRecords: { kind: 'owned', field: 'userId' },
  workoutPlans: { kind: 'owned', field: 'userId' },
  rateLimits: {
    kind: 'not_personal',
    reason:
      'A counter holds only a one-way hash of limiter, subject and time window, a count and an ' +
      'expiry. It cannot be traced back to the account, and the TTL index removes it within 24 hours.',
  },
  accountDeletionReceipts: {
    kind: 'kept_after_deletion',
    field: 'userId',
    retentionDays: 30,
    reason:
      'The account id and a SHA-256 hash of the receipt the phone sent with its deletion request. ' +
      'Kept so that phone can learn the deletion finished and remove its own copy of the workouts. ' +
      'It holds no email or profile data, and the TTL index removes it 30 days after the request.',
  },
};

/** Owned collections, in deletion order. */
export const OWNED_COLLECTIONS = (Object.keys(ACCOUNT_DATA) as CollectionKey[]).filter(
  (key): key is OwnedKey => ACCOUNT_DATA[key].kind === 'owned',
);

function ownerFilter(key: OwnedKey, userId: ObjectId): Filter<FoodDoc> {
  // `foods` is keyed on ownerId, everything else on userId; both hold the account's ObjectId.
  return { [ACCOUNT_DATA[key].field]: userId } as unknown as Filter<FoodDoc>;
}

function collection(collections: Collections, key: OwnedKey) {
  // Every owned collection is filtered on an ObjectId field; the document types differ.
  return collections[key] as unknown as Collections['foods'];
}

export type RecordCounts = Partial<Record<OwnedKey | 'users', number>>;

/** Deletes every owned record of the account (not the account document). Returns counts. */
export async function deleteOwnedRecords(db: Db, userId: ObjectId): Promise<RecordCounts> {
  const collections = getCollections(db);
  const deleted: RecordCounts = {};
  for (const key of OWNED_COLLECTIONS) {
    const { deletedCount } = await collection(collections, key).deleteMany(
      ownerFilter(key, userId),
    );
    if (deletedCount) deleted[key] = deletedCount;
  }
  return deleted;
}

/** Records of the account still present, by collection (the account document included). */
export async function remainingRecords(db: Db, userId: ObjectId): Promise<RecordCounts> {
  const collections = getCollections(db);
  const remaining: RecordCounts = {};
  for (const key of OWNED_COLLECTIONS) {
    const count = await collection(collections, key).countDocuments(ownerFilter(key, userId));
    if (count) remaining[key] = count;
  }
  const account = await collections.users.countDocuments({ _id: userId });
  if (account) remaining.users = account;
  return remaining;
}

export class AccountStillActiveError extends Error {
  constructor() {
    super('Refusing to delete the data of an active account. Lock it (pending_deletion) first.');
    this.name = 'AccountStillActiveError';
  }
}

export type PurgeResult =
  | { complete: true; deleted: RecordCounts; attempts: number }
  | { complete: false; remaining: RecordCounts; attempts: number };

/**
 * Deletes the account's records and then the account, retrying up to `maxAttempts` times, and
 * reports success only when nothing of the account is left.
 *
 * The account must already be locked (status `pending_deletion`) or gone: an active account is
 * never purged, so a bug or a mistyped id cannot erase someone who did not ask for it.
 */
export async function purgeAccount(
  db: Db,
  userId: ObjectId,
  { maxAttempts = 3 }: { maxAttempts?: number } = {},
): Promise<PurgeResult> {
  const { users } = getCollections(db);
  const account = await users.findOne({ _id: userId }, { projection: { status: 1 } });
  if (account && account.status !== 'pending_deletion') throw new AccountStillActiveError();

  const deleted: RecordCounts = {};
  let attempts = 0;
  while (attempts < maxAttempts) {
    attempts += 1;
    try {
      for (const [key, n] of Object.entries(await deleteOwnedRecords(db, userId)))
        deleted[key as OwnedKey] = (deleted[key as OwnedKey] ?? 0) + n;
      // The account document goes only once every owned record is verified gone, so a failure
      // part-way leaves the account locked (and findable for a retry), never half-orphaned.
      const owned = await remainingRecords(db, userId);
      delete owned.users;
      if (Object.keys(owned).length === 0) {
        const { deletedCount } = await users.deleteOne({ _id: userId, status: 'pending_deletion' });
        if (deletedCount) deleted.users = deletedCount;
      }
      if (Object.keys(await remainingRecords(db, userId)).length === 0)
        return { complete: true, deleted, attempts };
    } catch {
      // A database error part-way: try again. Every step is idempotent.
    }
  }
  // Not verified empty: never reported as success. `remaining` is best effort (the database may
  // still be failing); `complete: false` is what callers act on.
  const remaining = await remainingRecords(db, userId).catch((): RecordCounts => ({}));
  return { complete: false, remaining, attempts };
}
