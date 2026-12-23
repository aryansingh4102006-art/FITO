/**
 * Deletion receipts (see apps/api/src/server/modules/account/receipts.ts). Sent with the deletion
 * request, so FITO can later ask POST /api/v1/account-deletions/status how it turned out, even
 * though the account's sessions end as soon as deletion starts.
 *
 * - Made from 32 bytes of the operating system's secure random generator (expo-crypto). There is
 *   no fallback: if that generator fails, no receipt is made and nothing is sent.
 * - Kept in secure storage, as the refresh token is: encrypted with an Android Keystore key, and
 *   on iOS in the Keychain, readable only while the device is unlocked and never synced to iCloud
 *   or restored to another phone. One per account id; never written to the workout files or the
 *   deletion markers, and never logged.
 * - It grants nothing: the server answers only deleted, pending or not_found for it.
 */
import { DELETION_RECEIPT_BYTES, deletionReceiptSchema } from '@fito/shared';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** base64url without padding (RFC 4648 §5). */
export function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 8) / 6));
    for (let c = 0; c < chars; c += 1) out += BASE64URL[(n >> (18 - 6 * c)) & 63];
  }
  return out;
}

export type RandomBytes = (byteCount: number) => Uint8Array;

/** A new receipt. Throws if the secure generator fails or returns the wrong number of bytes. */
export function newDeletionReceipt(random: RandomBytes = getRandomBytes): string {
  const bytes = random(DELETION_RECEIPT_BYTES);
  if (!(bytes instanceof Uint8Array) || bytes.length !== DELETION_RECEIPT_BYTES)
    throw new Error('The secure random generator did not return a receipt.');
  return deletionReceiptSchema.parse(base64url(bytes));
}

export interface ReceiptVault {
  /** This account's receipt, or null if there is none (or it cannot be read). */
  load(userId: string): Promise<string | null>;
  /** Throws if it cannot be saved. */
  save(userId: string, receipt: string): Promise<void>;
  /** Never throws. */
  remove(userId: string): Promise<void>;
}

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** The secure-storage key for an account. Only ObjectId-shaped ids are accepted. */
export function receiptKey(userId: string): string {
  if (!/^[a-f0-9]{24}$/.test(userId)) throw new Error('Not an account id.');
  return `fito.deletion.receipt.${userId}`;
}

type Store = Pick<typeof SecureStore, 'getItemAsync' | 'setItemAsync' | 'deleteItemAsync'>;

export function createSecureReceiptVault(store: Store = SecureStore): ReceiptVault {
  return {
    async load(userId) {
      try {
        const value = await store.getItemAsync(receiptKey(userId), OPTIONS);
        return value !== null && deletionReceiptSchema.safeParse(value).success ? value : null;
      } catch {
        return null; // unreadable (e.g. the Keystore key was invalidated): treated as none
      }
    },
    async save(userId, receipt) {
      await store.setItemAsync(receiptKey(userId), deletionReceiptSchema.parse(receipt), OPTIONS);
    },
    async remove(userId) {
      try {
        await store.deleteItemAsync(receiptKey(userId), OPTIONS);
      } catch {
        // Nothing stored, or storage unavailable. A leftover receipt grants nothing.
      }
    },
  };
}

/** For tests: the same contract, in memory. */
export function createMemoryReceiptVault(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const vault: ReceiptVault & { data: Map<string, string> } = {
    data,
    load: async (userId) => data.get(userId) ?? null,
    save: async (userId, receipt) => {
      data.set(userId, deletionReceiptSchema.parse(receipt));
    },
    remove: async (userId) => {
      data.delete(userId);
    },
  };
  return vault;
}
