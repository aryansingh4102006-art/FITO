import { apiErrorBodySchema, userResponseSchema } from '@fito/shared';
import type { Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as forgot } from '@/app/api/v1/auth/password/forgot/route';
import { POST as reset } from '@/app/api/v1/auth/password/reset/route';
import { POST as refresh } from '@/app/api/v1/auth/refresh/route';
import { POST as resend } from '@/app/api/v1/auth/verify-email/resend/route';
import { POST as verify } from '@/app/api/v1/auth/verify-email/route';
import { GET as me } from '@/app/api/v1/me/route';
import { getDb } from '@/server/db/client';
import { getCollections } from '@/server/db/collections';
import { ensureIndexes } from '@/server/db/indexes';
import { INVALID_CODE } from '@/server/modules/auth/service';
import {
  bearer,
  call,
  captureSideEffects,
  codeFrom,
  loginUser,
  PASSWORD,
  registerUser,
} from './helpers/auth';
import { generateAuthKeys, startMemoryMongo, useServerEnv } from './helpers/env';

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
let db: Db;
let effects: ReturnType<typeof captureSideEffects>;
const keys = generateAuthKeys();
const NEW_PASSWORD = 'a brand new passphrase';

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

/** A code that is guaranteed to differ from `code`. */
const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

async function signedUpWithCode() {
  const session = await registerUser();
  await effects.flush();
  return { session, code: codeFrom(effects.emails.at(-1)) };
}

describe('email verification', () => {
  it('verifies with the emailed code, which works only once', async () => {
    const { session, code } = await signedUpWithCode();
    const auth = bearer(session.tokens.accessToken);

    const wrong = await call(verify, { code: wrongCode(code) }, auth);
    expect(wrong.status).toBe(400);
    expect(apiErrorBodySchema.parse(await wrong.json()).error.message).toBe(INVALID_CODE);

    const ok = await call(verify, { code }, auth);
    expect(ok.status).toBe(200);
    expect(userResponseSchema.parse(await ok.json()).user.emailVerified).toBe(true);

    const meRes = await call(me, undefined, auth, 'GET');
    expect(userResponseSchema.parse(await meRes.json()).user.emailVerified).toBe(true);
    expect(await getCollections(db).authCodes.countDocuments()).toBe(0);
  });

  it('requires a signed-in user', async () => {
    const { code } = await signedUpWithCode();
    expect((await call(verify, { code })).status).toBe(401);
    expect((await call(resend)).status).toBe(401);
  });

  it('deletes the code after 5 wrong guesses, so even the right code then fails', async () => {
    const { session, code } = await signedUpWithCode();
    const auth = bearer(session.tokens.accessToken);
    for (let i = 0; i < 5; i++)
      expect((await call(verify, { code: wrongCode(code) }, auth)).status).toBe(400);
    expect((await call(verify, { code }, auth)).status).toBe(400);
  });

  it('caps parallel guesses at the attempt limit', async () => {
    const { session, code } = await signedUpWithCode();
    const auth = bearer(session.tokens.accessToken);
    const guesses = Array.from({ length: 9 }, () => call(verify, { code: wrongCode(code) }, auth));
    await Promise.all(guesses);
    const doc = await getCollections(db).authCodes.findOne({});
    expect(doc === null || doc.attempts <= 5).toBe(true);
    expect((await call(verify, { code }, auth)).status).toBe(400);
  });

  it('rejects an expired code', async () => {
    const { session, code } = await signedUpWithCode();
    await getCollections(db).authCodes.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1) } },
    );
    expect((await call(verify, { code }, bearer(session.tokens.accessToken))).status).toBe(400);
  });

  it('resends a new code that replaces the old one, and rate-limits resends', async () => {
    const { session, code: first } = await signedUpWithCode();
    const auth = bearer(session.tokens.accessToken);

    const res = await call(resend, undefined, auth);
    expect(res.status).toBe(202);
    await effects.flush();
    const second = codeFrom(effects.emails.at(-1));
    expect(effects.emails).toHaveLength(2);

    if (first !== second) expect((await call(verify, { code: first }, auth)).status).toBe(400);
    expect((await call(verify, { code: second }, auth)).status).toBe(200);

    // Already verified: accepted, but nothing is sent.
    expect((await call(resend, undefined, auth)).status).toBe(202);
    await effects.flush();
    expect(effects.emails).toHaveLength(2);
    expect((await call(resend, undefined, auth)).status).toBe(202);
    expect((await call(resend, undefined, auth)).status).toBe(429);
  });
});

describe('password reset', () => {
  it('answers the same for unknown and known emails, and only emails real accounts', async () => {
    await registerUser();
    await effects.flush();
    effects.emails.length = 0;

    const unknown = await call(forgot, { email: 'nobody@example.com' });
    const known = await call(forgot, { email: 'Lifter@example.com' });
    expect([unknown.status, known.status]).toEqual([202, 202]);
    expect(await unknown.json()).toEqual(await known.json());

    await effects.flush();
    expect(effects.emails.map((e) => e.to)).toEqual(['lifter@example.com']);
    expect(effects.emails[0]?.subject).toContain('Reset');
  });

  it('sets the new password, signs out every session and verifies the email', async () => {
    const { session } = await signedUpWithCode();
    const otherDevice = await loginUser();
    const otherTokens = (await otherDevice.json()).tokens as { refreshToken: string };

    await call(forgot, { email: 'lifter@example.com' });
    await effects.flush();
    const code = codeFrom(effects.emails.at(-1));

    const wrong = await call(reset, {
      email: 'lifter@example.com',
      code: wrongCode(code),
      newPassword: NEW_PASSWORD,
    });
    expect(wrong.status).toBe(400);

    const ok = await call(reset, { email: 'lifter@example.com', code, newPassword: NEW_PASSWORD });
    expect(ok.status).toBe(204);

    expect((await loginUser('lifter@example.com', PASSWORD)).status).toBe(401);
    expect((await loginUser('lifter@example.com', NEW_PASSWORD)).status).toBe(200);

    expect((await call(me, undefined, bearer(session.tokens.accessToken), 'GET')).status).toBe(401);
    expect((await call(refresh, { refreshToken: session.tokens.refreshToken })).status).toBe(401);
    expect((await call(refresh, { refreshToken: otherTokens.refreshToken })).status).toBe(401);

    const user = await getCollections(db).users.findOne({ email: 'lifter@example.com' });
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date);

    await effects.flush();
    expect(effects.emails.at(-1)?.subject).toBe('Your FITO password was changed');
    // The code is single-use.
    const again = await call(reset, {
      email: 'lifter@example.com',
      code,
      newPassword: 'yet another passphrase',
    });
    expect(again.status).toBe(400);
  });

  it('rejects a weak new password and gives unknown emails the wrong-code answer', async () => {
    await registerUser();
    await call(forgot, { email: 'lifter@example.com' });
    await effects.flush();
    const code = codeFrom(effects.emails.at(-1));

    expect(
      (await call(reset, { email: 'lifter@example.com', code, newPassword: 'short' })).status,
    ).toBe(400);

    const unknown = await call(reset, {
      email: 'nobody@example.com',
      code: '123456',
      newPassword: NEW_PASSWORD,
    });
    expect(unknown.status).toBe(400);
    expect(apiErrorBodySchema.parse(await unknown.json()).error.message).toBe(INVALID_CODE);
  });

  it('does not accept a verification code as a reset code', async () => {
    const { code } = await signedUpWithCode();
    const res = await call(reset, { email: 'lifter@example.com', code, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(400);
  });

  it('rate-limits reset requests per email', async () => {
    await registerUser();
    for (let i = 0; i < 3; i++)
      expect((await call(forgot, { email: 'lifter@example.com' })).status).toBe(202);
    expect((await call(forgot, { email: 'lifter@example.com' })).status).toBe(429);
    // A different email is unaffected, and an unknown one is limited the same way.
    expect((await call(forgot, { email: 'nobody@example.com' })).status).toBe(202);
  });
});
