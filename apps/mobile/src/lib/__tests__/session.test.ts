import type { AuthSessionResponse } from '@fito/shared';
import { ApiClientError, type ApiRequest } from '@/lib/api/client';
import { SESSION_ENDED, createSessionManager, type SessionDeps } from '@/lib/auth/session';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const NOW = Date.parse('2026-12-19T09:00:00.000Z');
const USER = {
  id: '6751f0a1b2c3d4e5f6a7b8c9',
  email: 'ada@example.com',
  emailVerified: false,
  onboardingCompleted: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

let issued = 0;
function sessionResponse(accessTtlMs = 15 * 60_000): AuthSessionResponse {
  issued += 1;
  return {
    user: USER,
    tokens: {
      tokenType: 'Bearer',
      accessToken: `access-${issued}`,
      accessTokenExpiresAt: new Date(NOW + accessTtlMs).toISOString(),
      refreshToken: `refresh-${issued}`.padEnd(43, 'x'),
      refreshTokenExpiresAt: new Date(NOW + 30 * 86_400_000).toISOString(),
    },
  };
}

const unauthenticated = () => new ApiClientError('UNAUTHENTICATED', 'Session expired.', 401);
const offline = () => new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.');

type Handler = (req: ApiRequest<unknown>) => Promise<unknown>;

function setup(options: { stored?: string | null; handler: Handler; allowPreview?: boolean }) {
  let stored = options.stored ?? null;
  const storage = {
    load: jest.fn(async () => stored),
    save: jest.fn(async (token: string) => {
      stored = token;
    }),
    clear: jest.fn(async () => {
      stored = null;
    }),
  };
  const request = jest.fn(options.handler) as jest.Mock & SessionDeps['request'];
  const manager = createSessionManager({
    request,
    storage,
    device: () => ({ platform: 'android', appVersion: '0.1.0' }),
    now: () => NOW,
    allowPreview: options.allowPreview ?? false,
  });
  return { manager, request, storage, stored: () => stored };
}

const paths = (request: jest.Mock) =>
  request.mock.calls.map(([req]) => (req as ApiRequest<unknown>).path);

beforeEach(() => {
  issued = 0;
});

describe('session bootstrap', () => {
  it('starts signed out when nothing is stored, without calling the server', async () => {
    const { manager, request } = setup({ handler: async () => undefined });
    await manager.bootstrap();
    expect(manager.getState()).toEqual({ status: 'signedOut' });
    expect(request).not.toHaveBeenCalled();
  });

  it('resumes a stored session and stores the rotated refresh token', async () => {
    const { manager, request, stored } = setup({
      stored: 'stored-token',
      handler: async () => sessionResponse(),
    });
    await manager.bootstrap();
    expect(manager.getState()).toEqual({ status: 'signedIn', user: USER });
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/auth/refresh',
      body: { refreshToken: 'stored-token' },
    });
    expect(stored()).toBe('refresh-1'.padEnd(43, 'x'));
  });

  it('keeps the stored session when offline and reports the server as unreachable', async () => {
    const { manager, stored } = setup({
      stored: 'stored-token',
      handler: async () => {
        throw offline();
      },
    });
    await manager.bootstrap();
    expect(manager.getState()).toEqual({
      status: 'unreachable',
      message: 'Could not reach the FITO server.',
    });
    expect(stored()).toBe('stored-token');
  });

  it('stays on the unavailable state while retrying, then resumes', async () => {
    let online = false;
    const { manager } = setup({
      stored: 'stored-token',
      handler: async () => {
        if (!online) throw offline();
        return sessionResponse();
      },
    });
    await manager.bootstrap();
    const seen: string[] = [];
    manager.subscribe(() => seen.push(manager.getState().status));
    online = true;
    await manager.bootstrap();
    expect(seen).toEqual(['signedIn']);
  });

  it('ends the session when the server rejects the stored refresh token', async () => {
    const { manager, stored } = setup({
      stored: 'revoked-token',
      handler: async () => {
        throw unauthenticated();
      },
    });
    await manager.bootstrap();
    expect(manager.getState()).toEqual({ status: 'signedOut', notice: SESSION_ENDED });
    expect(stored()).toBeNull();
  });

  it('notifies subscribers of every state change', async () => {
    const { manager } = setup({ stored: 't', handler: async () => sessionResponse() });
    const seen: string[] = [];
    const unsubscribe = manager.subscribe(() => seen.push(manager.getState().status));
    await manager.bootstrap();
    unsubscribe();
    expect(seen).toEqual(['loading', 'signedIn']);
  });
});

describe('sign in, register and sign out', () => {
  it('signs in with device info and keeps the access token out of storage', async () => {
    const { manager, request, storage } = setup({ handler: async () => sessionResponse() });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      path: '/api/v1/auth/login',
      body: {
        email: USER.email,
        password: 'correct horse battery',
        device: { platform: 'android', appVersion: '0.1.0' },
      },
    });
    expect(manager.getState()).toEqual({ status: 'signedIn', user: USER });
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(storage.save.mock.calls[0]?.[0]).not.toContain('access');
  });

  it('registers with the terms acceptance', async () => {
    const { manager, request } = setup({ handler: async () => sessionResponse() });
    await manager.register({
      email: USER.email,
      password: 'correct horse battery',
      acceptTerms: true,
    });
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      path: '/api/v1/auth/register',
      body: { acceptTerms: true },
    });
    expect(manager.getState().status).toBe('signedIn');
  });

  it('leaves the state unchanged when sign-in fails', async () => {
    const { manager, storage } = setup({
      handler: async () => {
        throw new ApiClientError('UNAUTHENTICATED', 'Email or password is incorrect.', 401);
      },
    });
    await manager.bootstrap();
    await expect(manager.signIn({ email: USER.email, password: 'nope' })).rejects.toThrow(
      'Email or password is incorrect.',
    );
    expect(manager.getState()).toEqual({ status: 'signedOut' });
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('signs out locally first, then revokes on the server', async () => {
    const { manager, request, stored } = setup({
      handler: async (req) => (req.path === '/api/v1/auth/logout' ? undefined : sessionResponse()),
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    const token = stored();
    await manager.signOut();
    expect(manager.getState()).toEqual({ status: 'signedOut' });
    expect(stored()).toBeNull();
    expect(request.mock.calls[1]?.[0]).toMatchObject({
      path: '/api/v1/auth/logout',
      body: { refreshToken: token },
      schema: null,
    });
  });

  it('still signs out when the server cannot be reached', async () => {
    const { manager, stored } = setup({
      handler: async (req) => {
        if (req.path === '/api/v1/auth/logout') throw offline();
        return sessionResponse();
      },
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await expect(manager.signOut()).resolves.toBeUndefined();
    expect(manager.getState().status).toBe('signedOut');
    expect(stored()).toBeNull();
  });
});

describe('authorized requests', () => {
  const ME = { method: 'GET' as const, path: '/api/v1/me', schema: null };

  it('sends the in-memory access token', async () => {
    const { manager, request } = setup({
      handler: async (req) => (req.path === '/api/v1/me' ? 'me' : sessionResponse()),
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await expect(manager.authorized(ME)).resolves.toBe('me');
    expect(request.mock.calls[1]?.[0]).toMatchObject({
      path: '/api/v1/me',
      accessToken: 'access-1',
    });
  });

  it('refreshes once, single-flight, when parallel requests find the token expired', async () => {
    const { manager, request } = setup({
      handler: async (req) => {
        if (req.path === '/api/v1/me') return req.accessToken;
        // The first session's access token is already inside the expiry margin.
        return sessionResponse(issued === 0 ? 10_000 : 15 * 60_000);
      },
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    const results = await Promise.all([
      manager.authorized(ME),
      manager.authorized(ME),
      manager.authorized(ME),
    ]);
    expect(results).toEqual(['access-2', 'access-2', 'access-2']);
    expect(paths(request).filter((p) => p === '/api/v1/auth/refresh')).toHaveLength(1);
  });

  it('refreshes and retries once after a 401', async () => {
    let meCalls = 0;
    const { manager, request } = setup({
      handler: async (req) => {
        if (req.path !== '/api/v1/me') return sessionResponse();
        meCalls += 1;
        if (meCalls === 1) throw unauthenticated();
        return req.accessToken;
      },
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await expect(manager.authorized(ME)).resolves.toBe('access-2');
    expect(paths(request)).toEqual([
      '/api/v1/auth/login',
      '/api/v1/me',
      '/api/v1/auth/refresh',
      '/api/v1/me',
    ]);
  });

  it('ends the session when the refresh after a 401 is rejected', async () => {
    const { manager, stored } = setup({
      handler: async (req) => {
        if (req.path === '/api/v1/auth/login') return sessionResponse();
        throw unauthenticated();
      },
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await expect(manager.authorized(ME)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(manager.getState()).toEqual({ status: 'signedOut', notice: SESSION_ENDED });
    expect(stored()).toBeNull();
  });

  it('does not retry errors other than 401', async () => {
    const { manager, request } = setup({
      handler: async (req) => {
        if (req.path === '/api/v1/me') throw new ApiClientError('FORBIDDEN', 'No.', 403);
        return sessionResponse();
      },
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await expect(manager.authorized(ME)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(paths(request)).toEqual(['/api/v1/auth/login', '/api/v1/me']);
    expect(manager.getState().status).toBe('signedIn');
  });
});

describe('user updates and preview mode', () => {
  it('updates the signed-in user after verification', async () => {
    const { manager } = setup({ handler: async () => sessionResponse() });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    manager.setUser({ ...USER, emailVerified: true });
    expect(manager.getState()).toEqual({
      status: 'signedIn',
      user: { ...USER, emailVerified: true },
    });
  });

  it('allows preview mode only when enabled (development builds)', async () => {
    const disabled = setup({ handler: async () => undefined });
    await disabled.manager.bootstrap();
    disabled.manager.enterPreview();
    expect(disabled.manager.getState().status).toBe('signedOut');

    const enabled = setup({ handler: async () => undefined, allowPreview: true });
    await enabled.manager.bootstrap();
    enabled.manager.enterPreview();
    expect(enabled.manager.getState().status).toBe('preview');
    enabled.manager.exitPreview();
    expect(enabled.manager.getState().status).toBe('signedOut');
  });
});
