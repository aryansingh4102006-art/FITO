/**
 * Email + password authentication (ARCHITECTURE.md §3.3, §7: S3, S4, S5, S6).
 *
 * Rules worth knowing:
 * - Login failures share one generic message and take the same time whether or not the email
 *   exists (a dummy Argon2 check runs for unknown emails).
 * - Forgot-password always answers "accepted", and sends its email after the response.
 * - Refresh tokens rotate on every use. Reusing an old one revokes the whole session.
 * - Password reset revokes every session. Access tokens die with their session (authenticate.ts).
 */
import {
  TERMS_VERSION,
  type AuthSessionResponse,
  type AuthUser,
  type DeviceInfo,
  type ForgotPasswordRequest,
  type LoginRequest,
  type RegisterRequest,
  type ResetPasswordRequest,
} from '@fito/shared';
import { MongoServerError, type ObjectId } from 'mongodb';
import { consumeCode, issueCode } from '@/server/auth/codes';
import { burnPasswordCheck, hashPassword, verifyPassword } from '@/server/auth/password';
import { signAccessToken } from '@/server/auth/tokens';
import type { UserDoc } from '@/server/db/collections';
import { defer } from '@/server/http/defer';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import type { Logger } from '@/server/log/logger';
import { getMailer } from '@/server/mail/mailer';
import {
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
} from '@/server/mail/templates';
import {
  findUserByEmail,
  findUserById,
  insertPasswordUser,
  markEmailVerified,
  setPasswordHash,
  toAuthUser,
} from '@/server/modules/users/repository';
import { DELETE_MESSAGES, finishPendingDeletion } from '@/server/modules/account/service';
import type { AuthDeps } from './deps';
import {
  createSession,
  findSessionByToken,
  revokeAllSessions,
  revokeSession,
  rotateRefreshToken,
  type IssuedRefreshToken,
} from './sessions';

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** Every auth rate limit, in one place for review (S6). */
export const AUTH_LIMITS = {
  registerIp: { name: 'register:ip', limit: 5, windowSeconds: HOUR },
  loginIp: { name: 'login:ip', limit: 20, windowSeconds: 15 * MINUTE },
  loginEmail: { name: 'login:email', limit: 10, windowSeconds: 15 * MINUTE },
  refreshIp: { name: 'refresh:ip', limit: 60, windowSeconds: 15 * MINUTE },
  verifyUser: { name: 'verify:user', limit: 10, windowSeconds: 15 * MINUTE },
  resendUser: { name: 'resend:user', limit: 3, windowSeconds: 15 * MINUTE },
  forgotIp: { name: 'forgot:ip', limit: 5, windowSeconds: HOUR },
  forgotEmail: { name: 'forgot:email', limit: 3, windowSeconds: HOUR },
  resetIp: { name: 'reset:ip', limit: 10, windowSeconds: 15 * MINUTE },
  resetEmail: { name: 'reset:email', limit: 10, windowSeconds: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

export const INVALID_CREDENTIALS = 'Email or password is incorrect.';
export const SESSION_EXPIRED = 'Your session has ended. Sign in again.';
export const INVALID_CODE = 'That code is incorrect or has expired. Request a new one.';

export interface RequestContext {
  /** Trusted client IP, or null when unknown (IP limits are then skipped). */
  ip: string | null;
  log: Logger;
  now?: Date;
}

async function limitByIp(deps: AuthDeps, rule: RateLimitRule, ctx: RequestContext, now: Date) {
  if (ctx.ip) await enforceRateLimit(deps.db, rule, ctx.ip, now);
}

async function startSession(
  deps: AuthDeps,
  user: UserDoc,
  device: DeviceInfo | undefined,
  now: Date,
): Promise<AuthSessionResponse> {
  const refresh = await createSession(deps.db, user._id, device, now);
  return sessionResponse(deps, user, refresh, now);
}

async function sessionResponse(
  deps: AuthDeps,
  user: UserDoc,
  refresh: IssuedRefreshToken,
  now: Date,
): Promise<AuthSessionResponse> {
  const access = await signAccessToken(
    deps.jwtPrivateKey,
    { userId: user._id.toHexString(), sessionId: refresh.sessionId },
    now,
  );
  return {
    user: toAuthUser(user),
    tokens: {
      tokenType: 'Bearer',
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    },
  };
}

/** Issues a code and emails it after the response. A failed send is logged; the user can resend. */
async function sendCode(
  deps: AuthDeps,
  user: UserDoc,
  purpose: 'email_verification' | 'password_reset',
  now: Date,
): Promise<void> {
  const code = await issueCode(deps.db, deps.codeSecret, user._id, purpose, now);
  const message =
    purpose === 'email_verification'
      ? verificationEmail(user.email, code)
      : passwordResetEmail(user.email, code);
  defer(`email:${purpose}`, () => getMailer().send(message));
}

export async function register(
  deps: AuthDeps,
  input: RegisterRequest,
  ctx: RequestContext,
): Promise<AuthSessionResponse> {
  const now = ctx.now ?? new Date();
  await limitByIp(deps, AUTH_LIMITS.registerIp, ctx, now);

  const taken = new AppError(
    'CONFLICT',
    'An account with this email already exists. Sign in, or reset your password.',
  );
  const existing = await findUserByEmail(deps.db, input.email);
  if (existing?.status === 'pending_deletion') {
    // The previous owner of this email deleted their account; finish that first.
    if (!(await finishPendingDeletion(deps.db, existing, ctx.log, 'sign-up')))
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        "We can't create this account right now. Try again in a few minutes.",
      );
  } else if (existing) throw taken;

  let user: UserDoc;
  try {
    user = await insertPasswordUser(
      deps.db,
      {
        email: input.email,
        passwordHash: await hashPassword(input.password),
        termsVersion: TERMS_VERSION,
      },
      now,
    );
  } catch (error) {
    // Two sign-ups for the same email at once: the unique index decides.
    if (error instanceof MongoServerError && error.code === 11000) throw taken;
    throw error;
  }

  ctx.log.info('User registered', { userId: user._id.toHexString() });
  await sendCode(deps, user, 'email_verification', now);
  return startSession(deps, user, input.device, now);
}

export async function login(
  deps: AuthDeps,
  input: LoginRequest,
  ctx: RequestContext,
): Promise<AuthSessionResponse> {
  const now = ctx.now ?? new Date();
  await limitByIp(deps, AUTH_LIMITS.loginIp, ctx, now);
  await enforceRateLimit(deps.db, AUTH_LIMITS.loginEmail, input.email, now);

  const user = await findUserByEmail(deps.db, input.email);
  if (!user?.passwordHash) {
    await burnPasswordCheck(input.password);
    throw new AppError('UNAUTHENTICATED', INVALID_CREDENTIALS);
  }
  const valid = await verifyPassword(user.passwordHash, input.password);
  if (valid && user.status === 'pending_deletion') {
    // A deletion that could not finish earlier. Only the owner (right password) gets here, so
    // saying what happened reveals nothing to anyone else.
    const deleted = await finishPendingDeletion(deps.db, user, ctx.log, 'sign-in');
    throw deleted
      ? new AppError('UNAUTHENTICATED', DELETE_MESSAGES.deleted)
      : new AppError('SERVICE_UNAVAILABLE', DELETE_MESSAGES.stillDeleting);
  }
  // Disabled accounts get the same answer as a wrong password.
  if (!valid || user.status !== 'active')
    throw new AppError('UNAUTHENTICATED', INVALID_CREDENTIALS);

  return startSession(deps, user, input.device, now);
}

export async function refresh(
  deps: AuthDeps,
  refreshToken: string,
  ctx: RequestContext,
): Promise<AuthSessionResponse> {
  const now = ctx.now ?? new Date();
  await limitByIp(deps, AUTH_LIMITS.refreshIp, ctx, now);

  const result = await rotateRefreshToken(deps.db, refreshToken, now);
  if (result.status === 'reused') {
    ctx.log.warn('Refresh token reuse detected: session revoked', {
      userId: result.userId.toHexString(),
    });
  }
  if (result.status !== 'rotated') throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);

  const user = await findUserById(deps.db, result.userId);
  if (!user || user.status !== 'active') {
    await revokeSession(deps.db, result.userId, result.issued.sessionId, now);
    throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  }
  return sessionResponse(deps, user, result.issued, now);
}

/** Ends the session the refresh token belongs to. Always succeeds, and reveals nothing. */
export async function logout(
  deps: AuthDeps,
  refreshToken: string,
  ctx: RequestContext,
): Promise<void> {
  const now = ctx.now ?? new Date();
  const session = await findSessionByToken(deps.db, refreshToken);
  if (session) await revokeSession(deps.db, session.userId, session.sessionId, now);
}

export async function getCurrentUser(deps: AuthDeps, userId: ObjectId): Promise<AuthUser> {
  const user = await findUserById(deps.db, userId);
  if (!user || user.status !== 'active') throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  return toAuthUser(user);
}

export async function verifyEmail(
  deps: AuthDeps,
  userId: ObjectId,
  code: string,
  ctx: RequestContext,
): Promise<AuthUser> {
  const now = ctx.now ?? new Date();
  await enforceRateLimit(deps.db, AUTH_LIMITS.verifyUser, userId.toHexString(), now);

  const user = await findUserById(deps.db, userId);
  if (!user) throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  if (user.emailVerifiedAt) return toAuthUser(user);

  if (!(await consumeCode(deps.db, deps.codeSecret, userId, 'email_verification', code, now))) {
    throw new AppError('VALIDATION_ERROR', INVALID_CODE);
  }
  const updated = await markEmailVerified(deps.db, userId, now);
  return toAuthUser(updated ?? user);
}

export async function resendVerification(
  deps: AuthDeps,
  userId: ObjectId,
  ctx: RequestContext,
): Promise<void> {
  const now = ctx.now ?? new Date();
  await enforceRateLimit(deps.db, AUTH_LIMITS.resendUser, userId.toHexString(), now);
  const user = await findUserById(deps.db, userId);
  if (user && !user.emailVerifiedAt) await sendCode(deps, user, 'email_verification', now);
}

/** Always resolves the same way, so the response never reveals whether an account exists. */
export async function forgotPassword(
  deps: AuthDeps,
  input: ForgotPasswordRequest,
  ctx: RequestContext,
): Promise<void> {
  const now = ctx.now ?? new Date();
  await limitByIp(deps, AUTH_LIMITS.forgotIp, ctx, now);
  await enforceRateLimit(deps.db, AUTH_LIMITS.forgotEmail, input.email, now);

  const user = await findUserByEmail(deps.db, input.email);
  if (user?.passwordHash && user.status === 'active') {
    await sendCode(deps, user, 'password_reset', now);
  }
}

export async function resetPassword(
  deps: AuthDeps,
  input: ResetPasswordRequest,
  ctx: RequestContext,
): Promise<void> {
  const now = ctx.now ?? new Date();
  await limitByIp(deps, AUTH_LIMITS.resetIp, ctx, now);
  await enforceRateLimit(deps.db, AUTH_LIMITS.resetEmail, input.email, now);

  const user = await findUserByEmail(deps.db, input.email);
  // An unknown email gets the same answer as a wrong code.
  if (!user || user.status !== 'active') throw new AppError('VALIDATION_ERROR', INVALID_CODE);
  if (!(await consumeCode(deps.db, deps.codeSecret, user._id, 'password_reset', input.code, now))) {
    throw new AppError('VALIDATION_ERROR', INVALID_CODE);
  }

  await setPasswordHash(deps.db, user._id, await hashPassword(input.newPassword), now);
  await revokeAllSessions(deps.db, user._id, now);
  ctx.log.info('Password reset: all sessions revoked', { userId: user._id.toHexString() });
  defer('email:password_changed', () => getMailer().send(passwordChangedEmail(user.email)));
}
