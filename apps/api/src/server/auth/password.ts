/**
 * Password hashing with Argon2id (security requirement S3).
 *
 * Parameters follow the OWASP Password Storage Cheat Sheet minimum for Argon2id:
 * 19 MiB of memory, 2 iterations, 1 degree of parallelism. The encoded PHC string stores them,
 * so they can be raised later without invalidating existing hashes.
 */
import { hash, verify, type Algorithm, type Options } from '@node-rs/argon2';

// `Algorithm` is a const enum, which isolatedModules cannot import as a value. 2 is Argon2id.
const ARGON2ID = 2 as Algorithm;

export const ARGON2_OPTIONS: Options = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/** True when `password` matches. Malformed hashes count as a mismatch instead of throwing. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Spends the same time as a real password check when no account exists for an email, so the
 * response time of a failed login does not reveal whether the email is registered.
 */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('fito-timing-equaliser-not-a-real-password');
  await verifyPassword(await dummyHash, password);
}
