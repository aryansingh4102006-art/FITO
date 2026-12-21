import { z } from 'zod';
import { existingPasswordSchema } from './auth';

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
});
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;

/** Sent only once every record of the account is verified gone. */
export const deleteAccountResponseSchema = z.object({ deleted: z.literal(true) });
export type DeleteAccountResponse = z.infer<typeof deleteAccountResponseSchema>;
