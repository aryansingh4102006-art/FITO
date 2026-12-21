import * as SecureStore from 'expo-secure-store';
import { clearRefreshToken, loadRefreshToken, saveRefreshToken } from '@/lib/auth/tokens';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const store = SecureStore as jest.Mocked<typeof SecureStore>;
const OPTIONS = { keychainAccessible: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY' };

beforeEach(() => jest.clearAllMocks());

describe('refresh token storage', () => {
  it('saves to secure storage, readable only while unlocked and never synced off the device', async () => {
    store.setItemAsync.mockResolvedValue();
    await saveRefreshToken('token-value');
    expect(store.setItemAsync).toHaveBeenCalledWith(
      'fito.auth.refreshToken',
      'token-value',
      OPTIONS,
    );
  });

  it('loads the stored token', async () => {
    store.getItemAsync.mockResolvedValue('token-value');
    await expect(loadRefreshToken()).resolves.toBe('token-value');
    expect(store.getItemAsync).toHaveBeenCalledWith('fito.auth.refreshToken', OPTIONS);
  });

  it('clears an unreadable token instead of failing (e.g. invalidated Keystore key)', async () => {
    store.getItemAsync.mockRejectedValue(new Error('Could not decrypt'));
    store.deleteItemAsync.mockResolvedValue();
    await expect(loadRefreshToken()).resolves.toBeNull();
    expect(store.deleteItemAsync).toHaveBeenCalledWith('fito.auth.refreshToken', OPTIONS);
  });

  it('treats clearing as best effort', async () => {
    store.deleteItemAsync.mockRejectedValue(new Error('unavailable'));
    await expect(clearRefreshToken()).resolves.toBeUndefined();
  });
});
