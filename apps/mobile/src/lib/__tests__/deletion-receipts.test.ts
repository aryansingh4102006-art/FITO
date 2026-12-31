import { deletionReceiptSchema } from '@fito/shared';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import appJson from '../../../app.json';
import {
  base64url,
  createSecureReceiptVault,
  newDeletionReceipt,
  receiptKey,
} from '@/lib/account/deletion-receipts';

jest.mock('expo-crypto', () => ({ getRandomBytes: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const random = Crypto.getRandomBytes as jest.Mock;
const store = SecureStore as jest.Mocked<typeof SecureStore>;
const OPTIONS = { keychainAccessible: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY' };
const A = 'a'.repeat(24);
const RECEIPT = newDeletionReceipt((n) => new Uint8Array(n).fill(7));

beforeEach(() => jest.clearAllMocks());

describe('newDeletionReceipt', () => {
  it("takes 32 bytes from the operating system's secure generator", () => {
    const bytes = Uint8Array.from({ length: 32 }, (_, i) => i * 8);
    random.mockReturnValue(bytes);
    const receipt = newDeletionReceipt();
    expect(random).toHaveBeenCalledWith(32);
    expect(receipt).toHaveLength(43);
    expect(deletionReceiptSchema.safeParse(receipt).success).toBe(true);
    // Node's Buffer.from(bytes).toString('base64url') for the same bytes.
    expect(receipt).toBe('AAgQGCAoMDhASFBYYGhweICIkJigqLC4wMjQ2ODo8Pg');
  });

  it('has no fallback: a failing or short generator makes no receipt', () => {
    random.mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(() => newDeletionReceipt()).toThrow('unavailable');
    random.mockReturnValue(new Uint8Array(16));
    expect(() => newDeletionReceipt()).toThrow('did not return a receipt');
  });
});

describe('base64url', () => {
  // Expected values from Node's Buffer.from(bytes).toString('base64url').
  it.each([
    [0, ''],
    [1, '-w'],
    [2, '-yA'],
    [3, '-yBF'],
    [31, '-yBFao-02f4jSG2St9wBJktwlbrfBClOc5i94gcsUQ'],
    [32, '-yBFao-02f4jSG2St9wBJktwlbrfBClOc5i94gcsUXY'],
    [33, '-yBFao-02f4jSG2St9wBJktwlbrfBClOc5i94gcsUXab'],
  ])('encodes %i bytes as RFC 4648 base64url without padding', (length, expected) => {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 251) % 256);
    expect(base64url(bytes)).toBe(expected);
  });
});

describe('the secure receipt vault', () => {
  const vault = createSecureReceiptVault();

  it('saves to secure storage, readable only while unlocked and never synced off the device', async () => {
    store.setItemAsync.mockResolvedValue();
    await vault.save(A, RECEIPT);
    expect(store.setItemAsync).toHaveBeenCalledWith(`fito.deletion.receipt.${A}`, RECEIPT, OPTIONS);
  });

  it('keeps one receipt per account id, and accepts only account ids as keys', () => {
    expect(receiptKey(A)).not.toBe(receiptKey('b'.repeat(24)));
    for (const bad of ['', '../token', 'fito.auth.refreshToken', A.toUpperCase()])
      expect(() => receiptKey(bad)).toThrow();
  });

  it('refuses to save something that is not a receipt', async () => {
    await expect(vault.save(A, 'not a receipt')).rejects.toThrow();
    expect(store.setItemAsync).not.toHaveBeenCalled();
  });

  it('loads it back, and treats a missing, malformed or unreadable value as none', async () => {
    store.getItemAsync.mockResolvedValueOnce(RECEIPT);
    await expect(vault.load(A)).resolves.toBe(RECEIPT);
    expect(store.getItemAsync).toHaveBeenCalledWith(`fito.deletion.receipt.${A}`, OPTIONS);

    store.getItemAsync.mockResolvedValueOnce(null);
    await expect(vault.load(A)).resolves.toBeNull();
    store.getItemAsync.mockResolvedValueOnce('tampered');
    await expect(vault.load(A)).resolves.toBeNull();
    store.getItemAsync.mockRejectedValueOnce(new Error('keystore key invalidated'));
    await expect(vault.load(A)).resolves.toBeNull();
  });

  it('removes it without throwing, even when storage fails', async () => {
    store.deleteItemAsync.mockRejectedValueOnce(new Error('unavailable'));
    await expect(vault.remove(A)).resolves.toBeUndefined();
    expect(store.deleteItemAsync).toHaveBeenCalledWith(`fito.deletion.receipt.${A}`, OPTIONS);
  });

  it('fails the save when storage fails, so the request is not sent', async () => {
    store.setItemAsync.mockRejectedValueOnce(new Error('unavailable'));
    await expect(vault.save(A, RECEIPT)).rejects.toThrow('unavailable');
  });
});

describe('device protection', () => {
  it('keeps SecureStore out of Android cloud backup and device transfer', () => {
    // The expo-secure-store config plugin adds backup rules that exclude its data unless
    // configureAndroidBackup is false.
    const entry = (appJson.expo.plugins as (string | [string, Record<string, unknown>])[]).find(
      (p) => (Array.isArray(p) ? p[0] : p) === 'expo-secure-store',
    );
    expect(entry).toBeDefined();
    const options = Array.isArray(entry) ? entry[1] : {};
    expect(options.configureAndroidBackup).not.toBe(false);
  });
});
