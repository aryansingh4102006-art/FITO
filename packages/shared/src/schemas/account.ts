import { z } from 'zod';
import { existingPasswordSchema } from './auth';

/**
 * A deletion receipt: 32 random bytes from the phone's secure random generator, base64url without
 * padding (43 characters). The phone sends it with the deletion request and keeps it, so it can
 * later ask whether that deletion finished, even after the account and its sessions are gone. It
 * grants no access and names no one: the server keeps only its SHA-256 hash.
 */
export const DELETION_RECEIPT_BYTES = 32;
export const deletionReceiptSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, 'A deletion receipt is 43 base64url characters.');
export type DeletionReceipt = z.infer<typeof deletionReceiptSchema>;

/** What the user types to confirm that deleting the account is intended. */
export const DELETE_ACCOUNT_CONFIRMATION = 'DELETE';

/**
 * POST /api/v1/me/delete. The password is checked again even though the request is signed in, so
 * an unlocked phone alone cannot erase an account.
 */
export const deleteAccountRequestSchema = z.object({
  password: existingPasswordSchema,
  confirm: z.literal(
    DELETE_ACCOUNT_CONFIRMATION,
    `Type ${DELETE_ACCOUNT_CONFIRMATION} to confirm.`,
  ),
  /** Optional, so a request without one behaves exactly as before. */
  receipt: deletionReceiptSchema.optional(),
});
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;

/** Sent only once every record of the account is verified gone. */
export const deleteAccountResponseSchema = z.object({ deleted: z.literal(true) });
export type DeleteAccountResponse = z.infer<typeof deleteAccountResponseSchema>;

/**
 * POST /api/v1/account-deletions/status. Public: the account's sessions end as soon as deletion
 * starts, so this is how the phone learns how a deletion it requested turned out.
 */
export const deletionStatusRequestSchema = z.object({ receipt: deletionReceiptSchema });
export type DeletionStatusRequest = z.infer<typeof deletionStatusRequestSchema>;

/**
 * - `deleted`: every record of the account is gone.
 * - `pending`: the account is locked and its deletion has not finished yet.
 * - `not_found`: nothing is known for this receipt (never received, expired after 30 days, or the
 *   deletion did not start). This is not a confirmation of anything.
 */
export const DELETION_STATUSES = ['deleted', 'pending', 'not_found'] as const;
export const deletionStatusResponseSchema = z.object({ status: z.enum(DELETION_STATUSES) });
export type DeletionStatusResponse = z.infer<typeof deletionStatusResponseSchema>;
