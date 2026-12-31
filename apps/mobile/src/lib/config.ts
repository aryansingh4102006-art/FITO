import { Platform } from 'react-native';

/**
 * Resolves the FITO API base URL. Only public configuration lives in the app:
 * EXPO_PUBLIC_API_URL is embedded in the bundle, so it must never hold a secret.
 * In development the defaults reach a local API (10.0.2.2 is the host machine from the Android emulator).
 * A release build accepts only an https:// address: anything else is treated as not configured, so
 * sign-in details and health data are never sent in clear text.
 */
export function resolveApiBaseUrl(
  envValue: string | undefined = process.env.EXPO_PUBLIC_API_URL,
  isDev: boolean = __DEV__,
  os: string = Platform.OS,
): string | null {
  const trimmed = envValue?.trim();
  if (trimmed) {
    if (!isDev && !/^https:\/\//i.test(trimmed)) return null;
    return trimmed.replace(/\/+$/, '');
  }
  if (isDev) return os === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
  return null;
}
