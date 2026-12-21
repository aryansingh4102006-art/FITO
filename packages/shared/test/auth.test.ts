import { describe, expect, it } from 'vitest';
import {
  emailSchema,
  loginRequestSchema,
  newPasswordSchema,
  oneTimeCodeSchema,
  refreshTokenSchema,
  registerRequestSchema,
} from '../src';

const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((i) => i.message) ?? [];

describe('auth contracts', () => {
  it('normalises emails to trimmed lowercase and rejects invalid ones', () => {
    expect(emailSchema.parse('  Lifter@Example.COM ')).toBe('lifter@example.com');
    expect(emailSchema.safeParse('lifter@').success).toBe(false);
    expect(emailSchema.safeParse(`${'a'.repeat(250)}@x.co`).success).toBe(false);
  });

  it('requires 10 to 128 characters for a new password, and one message per problem', () => {
    expect(newPasswordSchema.safeParse('correct horse battery').success).toBe(true);
    expect(messages(newPasswordSchema.safeParse('short'))).toEqual(['Use at least 10 characters.']);
    expect(messages(newPasswordSchema.safeParse(' '.repeat(12)))).toEqual([
      'Use at least 10 characters that are not spaces.',
    ]);
    expect(newPasswordSchema.safeParse('x'.repeat(129)).success).toBe(false);
  });

  it('does not apply new-password rules at login, so old short passwords give the generic error', () => {
    expect(loginRequestSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(true);
    expect(loginRequestSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });

  it('requires explicit acceptance of the terms', () => {
    const base = { email: 'a@b.co', password: 'correct horse battery' };
    expect(registerRequestSchema.safeParse({ ...base, acceptTerms: true }).success).toBe(true);
    expect(registerRequestSchema.safeParse({ ...base, acceptTerms: false }).success).toBe(false);
    expect(registerRequestSchema.safeParse(base).success).toBe(false);
  });

  it('accepts exactly 6-digit codes and 43-character base64url refresh tokens', () => {
    expect(oneTimeCodeSchema.parse(' 042195 ')).toBe('042195');
    for (const bad of ['12345', '1234567', '12a456'])
      expect(oneTimeCodeSchema.safeParse(bad).success).toBe(false);
    expect(refreshTokenSchema.safeParse('A'.repeat(43)).success).toBe(true);
    expect(refreshTokenSchema.safeParse('A'.repeat(42)).success).toBe(false);
    expect(refreshTokenSchema.safeParse(`${'A'.repeat(42)}=`).success).toBe(false);
  });
});
