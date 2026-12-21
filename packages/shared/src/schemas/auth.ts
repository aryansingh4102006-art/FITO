import { z } from 'zod';

/**
 * Auth contracts (ARCHITECTURE.md §3.3, §4.4, security requirements S3–S7).
 * The API validates requests with these, and the mobile app validates forms and responses.
 */

/** Emails are trimmed and lowercased before storage and lookup, so the unique index is case-insensitive. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email addresses are at most 254 characters.')
  .pipe(z.email('Enter a valid email address.'));

export const PASSWORD_MIN_LENGTH = 10;
/** An upper bound keeps hashing cost bounded: Argon2 time grows with input size. */
export const PASSWORD_MAX_LENGTH = 128;

/** Rules for a new password (S3). Not trimmed: spaces inside a passphrase are allowed. */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, {
    message: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
    // Stop here: a short password should get one message, not a second about spaces.
    abort: true,
  })
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`)
  .refine((value) => value.trim().length >= PASSWORD_MIN_LENGTH, {
    message: `Use at least ${PASSWORD_MIN_LENGTH} characters that are not spaces.`,
  });

/** A password being checked (login). Length rules are not revealed, only an upper bound applies. */
export const existingPasswordSchema = z
  .string()
  .min(1, 'Enter your password.')
  .max(PASSWORD_MAX_LENGTH);

export const ONE_TIME_CODE_LENGTH = 6;
export const oneTimeCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, `Enter the ${ONE_TIME_CODE_LENGTH}-digit code from the email.`);

/** Opaque refresh token: 32 random bytes, base64url (43 characters). */
export const refreshTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid refresh token.');

export const deviceSchema = z.object({
  platform: z.enum(['android', 'ios']),
  appVersion: z.string().trim().min(1).max(32),
});
export type DeviceInfo = z.infer<typeof deviceSchema>;

/** Current version of the terms the user accepts at sign-up. Stored with the consent. */
export const TERMS_VERSION = '2026-12';

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  acceptTerms: z.literal(true, 'You need to accept the terms to create an account.'),
  device: deviceSchema.optional(),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: existingPasswordSchema,
  device: deviceSchema.optional(),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const refreshRequestSchema = z.object({ refreshToken: refreshTokenSchema });
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

export const logoutRequestSchema = z.object({ refreshToken: refreshTokenSchema });
export type LogoutRequest = z.infer<typeof logoutRequestSchema>;

export const verifyEmailRequestSchema = z.object({ code: oneTimeCodeSchema });
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

export const forgotPasswordRequestSchema = z.object({ email: emailSchema });
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({
  email: emailSchema,
  code: oneTimeCodeSchema,
  newPassword: newPasswordSchema,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const authTokensSchema = z.object({
  tokenType: z.literal('Bearer'),
  accessToken: z.string().min(1),
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: refreshTokenSchema,
  refreshTokenExpiresAt: z.iso.datetime(),
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

/** The signed-in user as the app sees it. Never includes the password hash or token data. */
export const authUserSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/),
  email: z.string(),
  emailVerified: z.boolean(),
  /** False until the onboarding answers and the health-data consent are saved (PATCH /me). */
  onboardingCompleted: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

/** POST /auth/verify-email. */
export const userResponseSchema = z.object({ user: authUserSchema });
export type UserResponse = z.infer<typeof userResponseSchema>;

export const authSessionResponseSchema = z.object({
  user: authUserSchema,
  tokens: authTokensSchema,
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

/** Accepted-but-asynchronous responses (forgot password, resend code). Deliberately uninformative. */
export const acceptedResponseSchema = z.object({ status: z.literal('accepted') });
export type AcceptedResponse = z.infer<typeof acceptedResponseSchema>;
