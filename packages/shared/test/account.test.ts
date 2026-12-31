import { describe, expect, it } from 'vitest';
import {
  DELETE_ACCOUNT_CONFIRMATION,
  deleteAccountRequestSchema,
  deleteAccountResponseSchema,
  DELETION_RECEIPT_BYTES,
  deletionReceiptSchema,
  deletionStatusRequestSchema,
  deletionStatusResponseSchema,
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

describe('deletion receipts', () => {
  // 32 bytes, base64url without padding, as the app makes it.
  // 43 characters carry 258 bits, of which the last 2 are zero padding.
  const receipt = '-_' + 'Ab9'.repeat(13) + 'QA';

  it('is 256 bits in base64url, 43 characters', () => {
    expect(DELETION_RECEIPT_BYTES).toBe(32);
    expect(receipt).toHaveLength(43);
    expect(deletionReceiptSchema.safeParse(receipt).success).toBe(true);
    for (const bad of [
      '',
      receipt.slice(1),
      `${receipt}A`,
      `${receipt.slice(1)}=`,
      `${receipt.slice(1)}+`,
    ])
      expect(deletionReceiptSchema.safeParse(bad).success).toBe(false);
  });

  it('is optional in the deletion request, so the existing contract is unchanged', () => {
    const base = { password: 'correct horse battery', confirm: DELETE_ACCOUNT_CONFIRMATION };
    expect(deleteAccountRequestSchema.safeParse(base).success).toBe(true);
    expect(deleteAccountRequestSchema.parse({ ...base, receipt })).toEqual({ ...base, receipt });
    expect(deleteAccountRequestSchema.safeParse({ ...base, receipt: 'short' }).success).toBe(false);
  });

  it('has a status of deleted, pending or not_found, and nothing else', () => {
    expect(deletionStatusRequestSchema.safeParse({ receipt }).success).toBe(true);
    expect(deletionStatusRequestSchema.safeParse({}).success).toBe(false);
    for (const status of ['deleted', 'pending', 'not_found'])
      expect(deletionStatusResponseSchema.safeParse({ status }).success).toBe(true);
    for (const status of ['active', 'locked', true, undefined])
      expect(deletionStatusResponseSchema.safeParse({ status }).success).toBe(false);
  });
});
