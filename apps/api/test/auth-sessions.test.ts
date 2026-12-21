import { generateKeyPairSync } from 'node:crypto';
import { apiErrorBodySchema, authSessionResponseSchema, userResponseSchema } from '@fito/shared';
import { SignJWT } from 'jose';
import type { Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as logout } from '@/app/api/v1/auth/logout/route';
import { POST as refresh } from '@/app/api/v1/auth/refresh/route';
import { POST as register } from '@/app/api/v1/auth/register/route';
import { GET as me } from '@/app/api/v1/me/route';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { INVALID_CREDENTIALS } from '@/server/modules/auth/service';
import { signAccessToken } from '@/server/auth/tokens';
import {
  bearer,
  call,
  captureSideEffects,
  codeFrom,
  loginUser,
  PASSWORD,
  registerUser,
  type Route,
} from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
let effects: ReturnType<typeof captureSideEffects>;
const keys = generateAuthKeys();

beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
});
beforeEach(async () => {
  await useServerEnv({ MONGODB_URI: mongo.uri, ...keys });
  db = await getDb();
  await db.dropDatabase();
  await ensureIndexes(db);
  effects = captureSideEffects();
});

async function error(res: Response) {
  return apiErrorBodySchema.parse(await res.json());
}

async function getMe(accessToken: string, route: Route = me) {
  return call(route, undefined, bearer(accessToken), 'GET');
}

describe('registration', () => {
  it('creates an account, signs in, and emails a verification code', async () => {
    const res = await call(register, {
      email: '  Lifter@Example.COM ',
      password: PASSWORD,
      acceptTerms: true,
      device: { platform: 'android', appVersion: '0.1.0' },
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = authSessionResponseSchema.parse(await res.json());
    expect(body.user).toMatchObject({ email: 'lifter@example.com', emailVerified: false });
    expect(body.tokens.tokenType).toBe('Bearer');
    expect(JSON.stringify(body)).not.toMatch(/passwordHash|argon2/);

    const stored = await getCollections(db).users.findOne({ email: 'lifter@example.com' });
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored?.passwordHash).not.toContain(PASSWORD);
    expect(stored?.consents.terms.version).toBe('2026-12');

    await effects.flush();
    expect(effects.emails).toHaveLength(1);
    expect(effects.emails[0]).toMatchObject({ to: 'lifter@example.com' });
    const code = codeFrom(effects.emails[0]);
    const storedCode = await getCollections(db).authCodes.findOne({ userId: stored!._id });
    expect(storedCode?.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(storedCode?.codeHash).not.toContain(code);

    const token = await getCollections(db).refreshTokens.findOne({ userId: stored!._id });
    expect(token?.tokenHash).not.toBe(body.tokens.refreshToken);
    expect(token?.device).toEqual({ platform: 'android', appVersion: '0.1.0' });
  });

  it('rejects a second account for the same email, whatever its case', async () => {
    await registerUser('lifter@example.com');
    const res = await call(register, {
      email: 'LIFTER@example.com',
      password: PASSWORD,
      acceptTerms: true,
    });
    expect(res.status).toBe(409);
    expect((await error(res)).error.code).toBe('CONFLICT');
    expect(await getCollections(db).users.countDocuments()).toBe(1);
  });

  it('only lets one of two simultaneous sign-ups for the same email through', async () => {
    const attempt = () =>
      call(register, { email: 'race@example.com', password: PASSWORD, acceptTerms: true });
    const statuses = (await Promise.all([attempt(), attempt(), attempt()]))
      .map((r) => r.status)
      .sort();
    expect(statuses).toEqual([201, 409, 409]);
  });

  it('validates email, password strength and terms acceptance', async () => {
    const res = await call(register, {
      email: 'not-an-email',
      password: 'short',
      acceptTerms: false,
    });
    expect(res.status).toBe(400);
    const paths = (await error(res)).error.details?.map((d) => (d as { path: string }).path);
    expect(paths).toEqual(['body.email', 'body.password', 'body.acceptTerms']);

    const spaces = await call(register, {
      email: 'a@b.co',
      password: ' '.repeat(12),
      acceptTerms: true,
    });
    expect(spaces.status).toBe(400);

    const huge = await call(register, {
      email: 'a@b.co',
      password: 'x'.repeat(129),
      acceptTerms: true,
    });
    expect(huge.status).toBe(400);
  });

  it('ignores fields a client should not control', async () => {
    const res = await call(register, {
      email: 'sneaky@example.com',
      password: PASSWORD,
      acceptTerms: true,
      emailVerified: true,
      status: 'disabled',
      passwordHash: 'x',
    });
    expect(res.status).toBe(201);
    const stored = await getCollections(db).users.findOne({ email: 'sneaky@example.com' });
    expect(stored).toMatchObject({ status: 'active' });
    expect(stored?.emailVerifiedAt).toBeUndefined();
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
  });
});

describe('login', () => {
  it('signs in with the right password, case-insensitively by email', async () => {
    await registerUser();
    const res = await loginUser('LIFTER@example.com');
    expect(res.status).toBe(200);
    expect(authSessionResponseSchema.parse(await res.json()).user.email).toBe('lifter@example.com');
  });

  it('gives the same answer for a wrong password, an unknown email and a disabled account', async () => {
    await registerUser();
    await registerUser('disabled@example.com');
    await getCollections(db).users.updateOne(
      { email: 'disabled@example.com' },
      { $set: { status: 'disabled' } },
    );

    for (const res of [
      await loginUser('lifter@example.com', 'wrong password!!'),
      await loginUser('nobody@example.com'),
      await loginUser('disabled@example.com'),
    ]) {
      expect(res.status).toBe(401);
      expect((await error(res)).error).toEqual({
        code: 'UNAUTHENTICATED',
        message: INVALID_CREDENTIALS,
      });
    }
  });

  it('locks an email out after 10 attempts in 15 minutes, even with the right password', async () => {
    await registerUser();
    for (let i = 0; i < 10; i++)
      expect((await loginUser('lifter@example.com', `wrong-${i}-password`)).status).toBe(401);

    const blocked = await loginUser();
    expect(blocked.status).toBe(429);
    expect((await error(blocked)).error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // Another account is unaffected.
    await registerUser('other@example.com');
    expect((await loginUser('other@example.com')).status).toBe(200);
  }, 30_000);

  it('limits by client IP only when the proxy header is trusted', async () => {
    await useServerEnv({ MONGODB_URI: mongo.uri, ...keys, TRUST_PROXY: 'true' });
    effects = captureSideEffects();
    const fromIp = (ip: string, i: number) =>
      loginUser(`user${i}@example.com`, PASSWORD, { 'x-forwarded-for': `${ip}, 10.0.0.1` });

    for (let i = 0; i < 20; i++) expect((await fromIp('203.0.113.7', i)).status).toBe(401);
    expect((await fromIp('203.0.113.7', 99)).status).toBe(429);
    expect((await fromIp('198.51.100.2', 99)).status).toBe(401);
  }, 30_000);
});

describe('access tokens', () => {
  it('authorises GET /me and returns only the public user fields', async () => {
    const { tokens } = await registerUser();
    const res = await getMe(tokens.accessToken);
    expect(res.status).toBe(200);
    const body = userResponseSchema.parse(await res.json());
    expect(Object.keys(body.user).sort()).toEqual([
      'createdAt',
      'email',
      'emailVerified',
      'id',
      'onboardingCompleted',
    ]);
  });

  it('rejects missing, malformed, forged, tampered and expired tokens', async () => {
    const { tokens, user } = await registerUser();
    const deps = await getAuthDeps();
    const [header, payload, signature] = tokens.accessToken.split('.');

    const foreignKey = generateKeyPairSync('ed25519').privateKey;
    const forged = await signAccessToken(foreignKey, { userId: user.id, sessionId: 'x' });
    const otherUser = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload!, 'base64url').toString()),
        sub: 'f'.repeat(24),
      }),
    ).toString('base64url');
    const expired = await signAccessToken(
      deps.jwtPrivateKey,
      { userId: user.id, sessionId: 'x' },
      new Date(Date.now() - 16 * 60 * 1000),
    );
    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${payload}.`;
    const hs256 = await new SignJWT({ sid: 'x' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuer('fito-api')
      .setAudience('fito-app')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('a'.repeat(32)));

    const cases: [string, Record<string, string>][] = [
      ['missing', {}],
      ['not bearer', { authorization: `Basic ${tokens.accessToken}` }],
      ['garbage', bearer('abc.def.ghi')],
      ['foreign key', bearer(forged.token)],
      ['tampered subject', bearer(`${header}.${otherUser}.${signature}`)],
      ['expired', bearer(expired.token)],
      ['alg none', { authorization: `Bearer ${unsigned}` }],
      ['HS256', bearer(hs256)],
      ['refresh token as access', bearer(tokens.refreshToken)],
    ];
    for (const [label, headers] of cases) {
      const res = await call(me, undefined, headers, 'GET');
      expect(res.status, label).toBe(401);
    }
    const expiredRes = await getMe(expired.token);
    expect((await error(expiredRes)).error.message).toContain('expired');
  });
});

describe('refresh', () => {
  it('rotates the refresh token on every use', async () => {
    const first = (await registerUser()).tokens;
    const res = await call(refresh, { refreshToken: first.refreshToken });
    expect(res.status).toBe(200);
    const second = authSessionResponseSchema.parse(await res.json()).tokens;
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect((await getMe(second.accessToken)).status).toBe(200);

    const third = await call(refresh, { refreshToken: second.refreshToken });
    expect(third.status).toBe(200);
  });

  it('revokes the whole session when an old refresh token is reused', async () => {
    const stolen = (await registerUser()).tokens;
    const legit = authSessionResponseSchema.parse(
      await (await call(refresh, { refreshToken: stolen.refreshToken })).json(),
    ).tokens;

    const replay = await call(refresh, { refreshToken: stolen.refreshToken });
    expect(replay.status).toBe(401);

    // The thief's replay also ends the legitimate holder's session: both must sign in again.
    expect((await call(refresh, { refreshToken: legit.refreshToken })).status).toBe(401);
    expect((await getMe(legit.accessToken)).status).toBe(401);
    expect(effects.logs.some((r) => r.msg.includes('reuse detected'))).toBe(true);
  });

  it('lets at most one of two parallel refreshes with the same token succeed', async () => {
    const { tokens } = await registerUser();
    const results = await Promise.all([
      call(refresh, { refreshToken: tokens.refreshToken }),
      call(refresh, { refreshToken: tokens.refreshToken }),
    ]);
    expect(results.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
    expect(results.some((r) => r.status === 401)).toBe(true);
  });

  it('rejects unknown, expired and malformed refresh tokens', async () => {
    const { tokens, user } = await registerUser();
    expect((await call(refresh, { refreshToken: 'A'.repeat(43) })).status).toBe(401);
    expect((await call(refresh, { refreshToken: 'short' })).status).toBe(400);

    await getCollections(db).refreshTokens.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    expect((await call(refresh, { refreshToken: tokens.refreshToken })).status).toBe(401);
    expect(user.id).toMatch(/^[a-f0-9]{24}$/);
  });

  it('ends the session of an account that was disabled', async () => {
    const { tokens } = await registerUser();
    await getCollections(db).users.updateOne({}, { $set: { status: 'disabled' } });
    expect((await call(refresh, { refreshToken: tokens.refreshToken })).status).toBe(401);
    expect((await getMe(tokens.accessToken)).status).toBe(401);
  });
});

describe('logout', () => {
  it('revokes only the session it is called for, and its access token stops working at once', async () => {
    const phone = (await registerUser()).tokens;
    const tablet = authSessionResponseSchema.parse(await (await loginUser()).json()).tokens;

    const res = await call(logout, { refreshToken: phone.refreshToken });
    expect(res.status).toBe(204);

    expect((await getMe(phone.accessToken)).status).toBe(401);
    expect((await call(refresh, { refreshToken: phone.refreshToken })).status).toBe(401);
    expect((await getMe(tablet.accessToken)).status).toBe(200);
    expect((await call(refresh, { refreshToken: tablet.refreshToken })).status).toBe(200);
  });

  it('answers 204 for an unknown or already revoked token', async () => {
    const { tokens } = await registerUser();
    expect((await call(logout, { refreshToken: 'B'.repeat(43) })).status).toBe(204);
    expect((await call(logout, { refreshToken: tokens.refreshToken })).status).toBe(204);
    expect((await call(logout, { refreshToken: tokens.refreshToken })).status).toBe(204);
  });
});

describe('logging', () => {
  it('never logs passwords, tokens, codes or email addresses', async () => {
    const session = await registerUser('private@example.com');
    await loginUser('private@example.com', 'a wrong password');
    await call(refresh, { refreshToken: session.tokens.refreshToken });
    await call(refresh, { refreshToken: session.tokens.refreshToken }); // reuse: logs a warning
    await effects.flush();

    const text = JSON.stringify(effects.logs);
    expect(effects.logs.length).toBeGreaterThan(3);
    for (const secret of [
      PASSWORD,
      'a wrong password',
      'private@example.com',
      session.tokens.refreshToken,
      session.tokens.accessToken,
      codeFrom(effects.emails[0]),
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});
