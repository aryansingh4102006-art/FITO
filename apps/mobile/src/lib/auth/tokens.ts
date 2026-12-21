/**
 * Refresh-token storage (ARCHITECTURE.md §3.3, security requirement S1).
 *
 * - Android: expo-secure-store encrypts the value with a key held in the Android Keystore.
 * - iOS: stored in the Keychain, readable only while the device is unlocked, and never synced to
 *   iCloud or restored to another device (THIS_DEVICE_ONLY).
 *
 * Only the refresh token is persisted. The access token lives in memory (lib/auth/session.ts) and
 * is gone when the app process ends.
 */
import * as SecureStore from 'expo-secure-store';

const REFRESH_TOKEN_KEY = 'fito.auth.refreshToken';

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** The stored refresh token, or null. A token that cannot be read is cleared rather than reused. */
export async function loadRefreshToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY, OPTIONS);
  } catch {
    // Unreadable, e.g. after the Keystore key was invalidated. Start signed out.
    await clearRefreshToken();
    return null;
  }
}

export function saveRefreshToken(token: string): Promise<void> {
  return SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, OPTIONS);
}

export async function clearRefreshToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY, OPTIONS);
  } catch {
    // Nothing stored, or storage unavailable: either way nothing is left to clear.
  }
}
