/**
 * The Authenticator for withHandler: `Authorization: Bearer <access token>`.
 *
 * Besides the JWT checks, it confirms the token's session is still active. That costs one
 * indexed read per request, and in return logout, refresh-token reuse and password reset take
 * effect immediately instead of when the access token expires.
 */
import { ObjectId } from 'mongodb';
import { AppError } from '@/server/http/errors';
import type { Authenticator, Principal } from '@/server/http/handler';
import { cleanUpAfterWrite } from '@/server/modules/account/service';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { isSessionActive } from '@/server/modules/auth/sessions';
import { verifyAccessToken } from './tokens';

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

export const requireUser: Authenticator = async (req): Promise<Principal> => {
  const match = BEARER.exec(req.headers.get('authorization') ?? '');
  if (!match?.[1]) throw new AppError('UNAUTHENTICATED', 'Sign in to continue.');

  const deps = await getAuthDeps();
  const result = await verifyAccessToken(deps.jwtPrivateKey, match[1]);
  if (!result.ok) {
    throw new AppError(
      'UNAUTHENTICATED',
      result.reason === 'expired' ? 'Your access token has expired.' : 'Sign in to continue.',
    );
  }

  const { userId, sessionId } = result.claims;
  if (!(await isSessionActive(deps.db, new ObjectId(userId), sessionId, new Date()))) {
    throw new AppError('UNAUTHENTICATED', 'Your session has ended. Sign in again.');
  }
  return { userId, sessionId };
};

/**
 * After a signed-in write: if the account was deleted while the request was running, remove
 * whatever the request wrote (modules/account/service.ts). One indexed read otherwise.
 */
requireUser.afterWrite = async (principal, log) => {
  const { db } = await getAuthDeps();
  await cleanUpAfterWrite(db, new ObjectId(principal.userId), log);
};
