/**
 * Client session (ARCHITECTURE.md §3.3).
 *
 * - The access token is kept in memory only. The refresh token is in secure storage (tokens.ts).
 * - Refreshing is single-flight: parallel requests that need a new access token share one
 *   refresh call. That matters because the server treats a second use of a rotated refresh token
 *   as theft and ends the session.
 * - An authorised request that gets 401 refreshes once and retries once. If the refresh itself
 *   is rejected, the session ends and the app returns to sign-in.
 * - Being offline never signs the user out: the stored session is kept for the next attempt.
 * - Every way a session ends (signing out, the server ending it, an account deleted) runs
 *   `onSignedOut`, which deletes the photo caches (lib/device/photo-cache.ts).
 */
import {
  authSessionResponseSchema,
  type AuthSessionResponse,
  type AuthUser,
  type DeviceInfo,
} from '@fito/shared';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { ApiClientError, apiRequest, type ApiRequest } from '../api/client';
import { clearPhotoCaches } from '../device/photo-cache';
import { clearRefreshToken, loadRefreshToken, saveRefreshToken } from './tokens';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice?: string }
  /** A stored session exists but the server could not be reached to resume it. */
  | { status: 'unreachable'; message: string }
  | { status: 'signedIn'; user: AuthUser }
  /** Development builds only: browse the app with preview data and no account. */
  | { status: 'preview' };

export interface TokenStorage {
  load(): Promise<string | null>;
  save(token: string): Promise<void>;
  clear(): Promise<void>;
}

export interface SessionDeps {
  request: <T>(req: ApiRequest<T>) => Promise<T>;
  storage: TokenStorage;
  device: () => DeviceInfo | undefined;
  /** Milliseconds since the epoch. */
  now: () => number;
  allowPreview: boolean;
  /**
   * Local clean-up after any sign-out, before the signed-out screen shows. Failures are ignored:
   * clean-up never keeps a session alive.
   */
  onSignedOut?: () => Promise<unknown>;
}

/** Refresh this long before the access token expires, to absorb clock skew and latency. */
const EXPIRY_MARGIN_MS = 30_000;

export const SESSION_ENDED = 'Your session has ended. Sign in again.';

export type AuthorizedRequest<T> = Omit<ApiRequest<T>, 'accessToken'>;

export function createSessionManager(deps: SessionDeps) {
  let state: SessionState = { status: 'loading' };
  let access: { token: string; expiresAt: number } | null = null;
  let refreshToken: string | null = null;
  let inflightRefresh: Promise<string> | null = null;
  const listeners = new Set<() => void>();

  const setState = (next: SessionState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  async function adopt(session: AuthSessionResponse): Promise<void> {
    await deps.storage.save(session.tokens.refreshToken);
    refreshToken = session.tokens.refreshToken;
    access = {
      token: session.tokens.accessToken,
      expiresAt: Date.parse(session.tokens.accessTokenExpiresAt),
    };
    setState({ status: 'signedIn', user: session.user });
  }

  async function endLocally(notice?: string): Promise<void> {
    access = null;
    refreshToken = null;
    await deps.storage.clear();
    if (deps.onSignedOut)
      await Promise.resolve()
        .then(deps.onSignedOut)
        .catch(() => undefined);
    setState(notice ? { status: 'signedOut', notice } : { status: 'signedOut' });
  }

  /** Exchanges the refresh token for new tokens. Shared by every caller while in flight. */
  function refreshNow(): Promise<string> {
    inflightRefresh ??= (async () => {
      const token = refreshToken ?? (await deps.storage.load());
      if (!token) {
        await endLocally();
        throw new ApiClientError('UNAUTHENTICATED', 'Sign in to continue.');
      }
      try {
        const session = await deps.request({
          method: 'POST',
          path: '/api/v1/auth/refresh',
          body: { refreshToken: token },
          schema: authSessionResponseSchema,
        });
        await adopt(session);
        return session.tokens.accessToken;
      } catch (error) {
        // The server rejected the token (expired, revoked or reused): this session is over.
        if (error instanceof ApiClientError && error.code === 'UNAUTHENTICATED') {
          await endLocally(SESSION_ENDED);
        }
        throw error;
      }
    })().finally(() => {
      inflightRefresh = null;
    });
    return inflightRefresh;
  }

  async function freshAccessToken(): Promise<string> {
    if (access && access.expiresAt - EXPIRY_MARGIN_MS > deps.now()) return access.token;
    return refreshNow();
  }

  return {
    getState: (): SessionState => state,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /**
     * Resumes a stored session at launch, if there is one. Retrying from `unreachable` keeps that
     * state until there is an answer, so the screen stays up while it retries.
     */
    async bootstrap(): Promise<void> {
      if (state.status !== 'unreachable') setState({ status: 'loading' });
      refreshToken = await deps.storage.load();
      if (!refreshToken) return setState({ status: 'signedOut' });
      try {
        await refreshNow();
      } catch (error) {
        if (error instanceof ApiClientError && error.isConnectivity) {
          setState({ status: 'unreachable', message: error.message });
        } else if (state.status === 'loading' || state.status === 'unreachable') {
          // e.g. a server error: keep the stored token and let the user retry.
          setState({ status: 'unreachable', message: 'FITO could not restore your session.' });
        }
      }
    },

    /** `acceptTerms` must come from the user's explicit choice in the form. */
    async register(input: { email: string; password: string; acceptTerms: true }): Promise<void> {
      const device = deps.device();
      const session = await deps.request({
        method: 'POST',
        path: '/api/v1/auth/register',
        body: { ...input, ...(device ? { device } : {}) },
        schema: authSessionResponseSchema,
      });
      await adopt(session);
    },

    async signIn(input: { email: string; password: string }): Promise<void> {
      const device = deps.device();
      const session = await deps.request({
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { ...input, ...(device ? { device } : {}) },
        schema: authSessionResponseSchema,
      });
      await adopt(session);
    },

    /** Signs out on this device. The server revokes the session when it can be reached. */
    async signOut(): Promise<void> {
      const token = refreshToken ?? (await deps.storage.load());
      await endLocally();
      if (token) {
        await deps
          .request({
            method: 'POST',
            path: '/api/v1/auth/logout',
            body: { refreshToken: token },
            schema: null,
          })
          .catch(() => {
            // Offline: the token is already gone from this device and expires on the server.
          });
      }
    },

    /** Ends the session locally after the server revoked it (e.g. after a password reset). */
    endSession: (notice?: string) => endLocally(notice),

    /** Sends a request with a valid access token, refreshing and retrying once on 401. */
    async authorized<T>(request: AuthorizedRequest<T>): Promise<T> {
      const token = await freshAccessToken();
      try {
        return await deps.request({ ...request, accessToken: token });
      } catch (error) {
        if (!(error instanceof ApiClientError) || error.code !== 'UNAUTHENTICATED') throw error;
        const retried = await refreshNow();
        return deps.request({ ...request, accessToken: retried });
      }
    },

    /** Updates the signed-in user, e.g. after email verification. */
    setUser(user: AuthUser): void {
      if (state.status === 'signedIn') setState({ status: 'signedIn', user });
    },

    enterPreview(): void {
      if (deps.allowPreview) setState({ status: 'preview' });
    },

    exitPreview(): void {
      if (state.status === 'preview') setState({ status: 'signedOut' });
    },
  };
}

export type SessionManager = ReturnType<typeof createSessionManager>;

function currentDevice(): DeviceInfo | undefined {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return undefined;
  return { platform: Platform.OS, appVersion: Constants.expoConfig?.version ?? '0.0.0' };
}

/** The app's session. */
export const session: SessionManager = createSessionManager({
  request: apiRequest,
  storage: { load: loadRefreshToken, save: saveRefreshToken, clear: clearRefreshToken },
  device: currentDevice,
  now: () => Date.now(),
  allowPreview: __DEV__,
  onSignedOut: () => clearPhotoCaches(),
});
