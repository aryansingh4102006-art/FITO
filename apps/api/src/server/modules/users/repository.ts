/** Users repository: the only code that reads or writes the `users` collection. */
import type { AuthUser } from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { getCollections, type UserDoc } from '@/server/db/collections';

export function findUserByEmail(db: Db, email: string): Promise<UserDoc | null> {
  return getCollections(db).users.findOne({ email });
}

export function findUserById(db: Db, userId: ObjectId): Promise<UserDoc | null> {
  return getCollections(db).users.findOne({ _id: userId });
}

export interface NewPasswordUser {
  email: string;
  passwordHash: string;
  termsVersion: string;
}

/** Inserts a password account. Throws a MongoServerError with code 11000 if the email is taken. */
export async function insertPasswordUser(
  db: Db,
  input: NewPasswordUser,
  now: Date,
): Promise<UserDoc> {
  const user: UserDoc = {
    _id: new ObjectId(),
    email: input.email,
    passwordHash: input.passwordHash,
    authProviders: [{ provider: 'password' }],
    status: 'active',
    preferences: {
      units: 'metric',
      weekStartsOn: 1,
      notifications: { workoutReminders: false, mealReminders: false },
    },
    consents: { terms: { at: now, version: input.termsVersion } },
    createdAt: now,
    updatedAt: now,
  };
  await getCollections(db).users.insertOne(user);
  return user;
}

/** Marks the email verified (idempotent: keeps the first verification time). */
export async function markEmailVerified(
  db: Db,
  userId: ObjectId,
  now: Date,
): Promise<UserDoc | null> {
  return getCollections(db).users.findOneAndUpdate(
    { _id: userId },
    [{ $set: { emailVerifiedAt: { $ifNull: ['$emailVerifiedAt', now] }, updatedAt: now } }],
    { returnDocument: 'after' },
  );
}

/** Replaces the password hash. A reset code proves control of the email, so it also verifies it. */
export async function setPasswordHash(
  db: Db,
  userId: ObjectId,
  passwordHash: string,
  now: Date,
): Promise<void> {
  await getCollections(db).users.updateOne({ _id: userId }, [
    {
      $set: {
        // $literal: in a pipeline update a string starting with "$" (every Argon2 hash does)
        // would be read as a field path, and the password would silently not change.
        passwordHash: { $literal: passwordHash },
        emailVerifiedAt: { $ifNull: ['$emailVerifiedAt', now] },
        updatedAt: now,
      },
    },
  ]);
}

/** The public view of a user. Never includes the password hash, providers or consents. */
export function toAuthUser(user: UserDoc): AuthUser {
  return {
    id: user._id.toHexString(),
    email: user.email,
    emailVerified: user.emailVerifiedAt !== undefined,
    onboardingCompleted: user.onboardingCompletedAt !== undefined,
    createdAt: user.createdAt.toISOString(),
  };
}
