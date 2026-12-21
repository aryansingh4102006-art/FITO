import { describe, expect, it } from 'vitest';
import {
  DELETE_ACCOUNT_CONFIRMATION,
  deleteAccountRequestSchema,
  deleteAccountResponseSchema,
} from '../src';

describe('account deletion contract', () => {
  it('needs the password and the typed confirmation', () => {
    const ok = { password: 'correct horse battery', confirm: DELETE_ACCOUNT_CONFIRMATION };
    expect(deleteAccountRequestSchema.safeParse(ok).success).toBe(true);
    expect(deleteAccountRequestSchema.safeParse({ ...ok, confirm: 'delete' }).success).toBe(false);
    expect(deleteAccountRequestSchema.safeParse({ ...ok, confirm: undefined }).success).toBe(false);
    expect(deleteAccountRequestSchema.safeParse({ ...ok, password: '' }).success).toBe(false);
    expect(deleteAccountRequestSchema.safeParse({ confirm: 'DELETE' }).success).toBe(false);
  });

  it('checks passwords like sign-in does: no new-password rules, only an upper bound', () => {
    const confirm = DELETE_ACCOUNT_CONFIRMATION;
    expect(deleteAccountRequestSchema.safeParse({ password: 'short', confirm }).success).toBe(true);
    expect(
      deleteAccountRequestSchema.safeParse({ password: 'x'.repeat(129), confirm }).success,
    ).toBe(false);
  });

  it('reports success only as an explicit deleted: true', () => {
    expect(deleteAccountResponseSchema.safeParse({ deleted: true }).success).toBe(true);
    expect(deleteAccountResponseSchema.safeParse({ deleted: false }).success).toBe(false);
    expect(deleteAccountResponseSchema.safeParse({}).success).toBe(false);
  });
});
