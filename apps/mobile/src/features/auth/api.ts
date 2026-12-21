/** Auth requests that are not part of the session lifecycle (see lib/auth/session.ts for those). */
import {
  acceptedResponseSchema,
  userResponseSchema,
  type AuthUser,
  type ForgotPasswordRequest,
  type ResetPasswordRequest,
} from '@fito/shared';
import { apiRequest } from '@/lib/api/client';
import { session } from '@/lib/auth/session';

export async function verifyEmail(code: string): Promise<AuthUser> {
  const { user } = await session.authorized({
    method: 'POST',
    path: '/api/v1/auth/verify-email',
    body: { code },
    schema: userResponseSchema,
  });
  session.setUser(user);
  return user;
}

export async function resendVerificationCode(): Promise<void> {
  await session.authorized({
    method: 'POST',
    path: '/api/v1/auth/verify-email/resend',
    schema: acceptedResponseSchema,
  });
}

export async function requestPasswordReset(input: ForgotPasswordRequest): Promise<void> {
  await apiRequest({
    method: 'POST',
    path: '/api/v1/auth/password/forgot',
    body: input,
    schema: acceptedResponseSchema,
  });
}

export async function resetPassword(input: ResetPasswordRequest): Promise<void> {
  await apiRequest({
    method: 'POST',
    path: '/api/v1/auth/password/reset',
    body: input,
    schema: null,
  });
}
