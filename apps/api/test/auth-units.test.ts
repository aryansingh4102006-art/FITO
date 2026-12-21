import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { ObjectId, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as register } from '@/app/api/v1/auth/register/route';
import { consumeCode, issueCode, MAX_CODE_ATTEMPTS } from '@/server/auth/codes';
import { hashPassword, verifyPassword } from '@/server/auth/password';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  hashRefreshToken,
  newRefreshToken,
  signAccessToken,
  verifyAccessToken,
} from '@/server/auth/tokens';
import { EnvValidationError, parseEnv } from '@/server/config/env';
import { getDb } from '@/server/db/client';
import { ensureIndexes } from '@/server/db/indexes';
import { AppError } from '@/server/http/errors';
import { clientIp, enforceRateLimit } from '@/server/http/rate-limit';
import { call, PASSWORD } from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
const secret = randomBytes(32);

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
});
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
});

describe('password hashing', () => {
  it('uses Argon2id with OWASP parameters, a unique salt per hash, and verifies', async () => {
    const [a, b] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b);
    expect(await verifyPassword(a, PASSWORD)).toBe(true);
    expect(await verifyPassword(a, `${PASSWORD} `)).toBe(false);
    expect(await verifyPassword('not a hash', PASSWORD)).toBe(false);
  });
});

describe('tokens', () => {
  const key = generateKeyPairSync('ed25519').privateKey;
  const claims = { userId: new ObjectId().toHexString(), sessionId: 'session-1' };

  it('signs 15-minute EdDSA access tokens and verifies them', async () => {
    const now = new Date();
    const signed = await signAccessToken(key, claims, now);
    expect(signed.expiresAt.getTime() - Math.floor(now.getTime() / 1000) * 1000).toBe(
      ACCESS_TOKEN_TTL_SECONDS * 1000,
    );
    const header = JSON.parse(Buffer.from(signed.token.split('.')[0]!, 'base64url').toString());
    expect(header).toMatchObject({ alg: 'EdDSA', typ: 'JWT' });
    expect(await verifyAccessToken(key, signed.token)).toEqual({ ok: true, claims });
  });

  it('accepts a token just inside the clock tolerance and rejects one outside it', async () => {
    const justExpired = new Date(Date.now() - (ACCESS_TOKEN_TTL_SECONDS + 2) * 1000);
    expect(
      (await verifyAccessToken(key, (await signAccessToken(key, claims, justExpired)).token)).ok,
    ).toBe(true);
    const longExpired = new Date(Date.now() - (ACCESS_TOKEN_TTL_SECONDS + 30) * 1000);
    expect(
      await verifyAccessToken(key, (await signAccessToken(key, claims, longExpired)).token),
    ).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('creates 256-bit refresh tokens and stores only their SHA-256', () => {
    const { token, hash } = newRefreshToken();
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(hash).toBe(hashRefreshToken(token));
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(newRefreshToken().token).not.toBe(token);
  });
});

describe('one-time codes', () => {
  it('binds a code to its user and purpose', async () => {
    const alice = new ObjectId();
    const bob = new ObjectId();
    const code = await issueCode(db, secret, alice, 'password_reset');
    expect(code).toMatch(/^\d{6}$/);

    expect(await consumeCode(db, secret, bob, 'password_reset', code)).toBe(false);
    expect(await consumeCode(db, secret, alice, 'email_verification', code)).toBe(false);
    expect(await consumeCode(db, secret, alice, 'password_reset', code)).toBe(true);
    expect(await consumeCode(db, secret, alice, 'password_reset', code)).toBe(false);
  });

  it('does not accept a code checked with a different secret', async () => {
    const user = new ObjectId();
    const code = await issueCode(db, secret, user, 'email_verification');
    expect(await consumeCode(db, randomBytes(32), user, 'email_verification', code)).toBe(false);
  });

  it(`allows ${MAX_CODE_ATTEMPTS} attempts in total`, async () => {
    const user = new ObjectId();
    const code = await issueCode(db, secret, user, 'email_verification');
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < MAX_CODE_ATTEMPTS - 1; i++) {
      expect(await consumeCode(db, secret, user, 'email_verification', wrong)).toBe(false);
    }
    // The 5th attempt is still allowed, and is the last one.
    expect(await consumeCode(db, secret, user, 'email_verification', code)).toBe(true);
  });
});

describe('rate limiting', () => {
  const rule = { name: 'test:rule', limit: 3, windowSeconds: 60 };

  it('allows the limit, then throws RATE_LIMITED with Retry-After until the window ends', async () => {
    const now = new Date('2026-12-19T10:00:10Z');
    for (let i = 0; i < 3; i++) await enforceRateLimit(db, rule, 'subject', now);

    const error = await enforceRateLimit(db, rule, 'subject', now).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('RATE_LIMITED');
    expect((error as AppError).headers).toEqual({ 'Retry-After': '50' });

    await enforceRateLimit(db, rule, 'another subject', now);
    await enforceRateLimit(db, rule, 'subject', new Date('2026-12-19T10:01:00Z'));
  });

  it('counts parallel requests exactly', async () => {
    const now = new Date();
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => enforceRateLimit(db, rule, 'burst', now)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  });

  it('stores only hashed keys, never the subject', async () => {
    await enforceRateLimit(db, rule, 'person@example.com');
    const doc = await db.collection('rate_limits').findOne({});
    expect(doc?._id).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(doc)).not.toContain('person@example.com');
  });

  it('reads the client IP from X-Forwarded-For only when trusted', () => {
    const req = new Request('http://x', {
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    });
    expect(clientIp(req, true)).toBe('203.0.113.7');
    expect(clientIp(req, false)).toBeNull();
    expect(clientIp(new Request('http://x'), true)).toBeNull();
  });
});

describe('auth configuration', () => {
  it('returns 503 SERVICE_UNAVAILABLE instead of failing when keys or database are missing', async () => {
    const body = { email: 'a@example.com', password: PASSWORD, acceptTerms: true };

    await useServerEnv({ MONGODB_URI: mongo.uri });
    const noKeys = await call(register, body);
    expect(noKeys.status).toBe(503);
    expect((await noKeys.json()).error.code).toBe('SERVICE_UNAVAILABLE');

    await useServerEnv({ ...generateAuthKeys() });
    expect((await call(register, body)).status).toBe(503);
  });

  it('validates the key formats and requires everything in production', () => {
    expect(() =>
      parseEnv({
        JWT_PRIVATE_KEY: 'bm90IGEga2V5',
        AUTH_CODE_SECRET: randomBytes(32).toString('base64'),
      }),
    ).toThrow(EnvValidationError);
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(() =>
      parseEnv({
        JWT_PRIVATE_KEY: rsa.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
        AUTH_CODE_SECRET: randomBytes(32).toString('base64'),
      }),
    ).toThrow(/Ed25519/);
    expect(() =>
      parseEnv({ ...generateAuthKeys(), AUTH_CODE_SECRET: randomBytes(8).toString('base64') }),
    ).toThrow(/AUTH_CODE_SECRET/);
    expect(() => parseEnv({ JWT_PRIVATE_KEY: generateAuthKeys().JWT_PRIVATE_KEY })).toThrow(
      /AUTH_CODE_SECRET must be set together with JWT_PRIVATE_KEY/,
    );
    expect(() => parseEnv({ SMTP_URL: 'smtps://u:p@smtp.example.com' })).toThrow(/EMAIL_FROM/);

    try {
      parseEnv({ NODE_ENV: 'production' });
    } catch (error) {
      expect((error as EnvValidationError).issues.map((i) => i.variable)).toEqual([
        'MONGODB_URI',
        'MONGODB_DB_NAME',
        'JWT_PRIVATE_KEY',
        'AUTH_CODE_SECRET',
        'SMTP_URL',
        'EMAIL_FROM',
      ]);
    }
  });
});
