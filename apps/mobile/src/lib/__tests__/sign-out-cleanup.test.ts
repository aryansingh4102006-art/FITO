/**
 * Photo caches are deleted on every sign-out path, through the real session manager and the real
 * clean-up (lib/device/photo-cache.ts) on a fake file system.
 */
import type { AuthSessionResponse } from '@fito/shared';
import { ApiClientError, type ApiRequest } from '@/lib/api/client';
import { SESSION_ENDED, createSessionManager, type SessionDeps } from '@/lib/auth/session';
import {
  PHOTO_CACHE_FOLDERS,
  clearPhotoCaches,
  type CacheFileSystem,
} from '@/lib/device/photo-cache';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const NOW = Date.parse('2026-12-21T09:00:00.000Z');
const USER = {
  id: '6751f0a1b2c3d4e5f6a7b8c9',
  email: 'ada@example.com',
  emailVerified: true,
  onboardingCompleted: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};
const PHOTO_FOLDERS = PHOTO_CACHE_FOLDERS.map((name) => `cache/${name}`);
/** Must survive every clean-up: workout files, other cache entries, a same-named folder elsewhere. */
const KEPT = ['document/fito', 'cache/http-cache', 'document/Camera'];

/** A fake expo-file-system: folders are paths like "cache/Camera". */
function fakeDevice(options: { locked?: string[] } = {}) {
  const present = new Set([...PHOTO_FOLDERS, ...KEPT]);
  const locked = new Set(options.locked ?? []);
  const Paths = { cache: { uri: 'cache' }, document: { uri: 'document' } };
  class Directory {
    readonly path: string;
    constructor(parent: { uri: string }, name: string) {
      this.path = `${parent.uri}/${name}`;
    }
    get exists() {
      return present.has(this.path);
    }
    delete() {
      if (locked.has(this.path)) throw new Error('file in use');
      if (!present.has(this.path)) throw new Error('does not exist');
      present.delete(this.path);
    }
  }
  const fs = { Paths, Directory } as unknown as CacheFileSystem;
  return { fs: () => fs, present, photosLeft: () => PHOTO_FOLDERS.filter((p) => present.has(p)) };
}

let issued = 0;
function sessionResponse(): AuthSessionResponse {
  issued += 1;
  return {
    user: USER,
    tokens: {
      tokenType: 'Bearer',
      accessToken: `access-${issued}`,
      accessTokenExpiresAt: new Date(NOW + 15 * 60_000).toISOString(),
      refreshToken: `refresh-${issued}`.padEnd(43, 'x'),
      refreshTokenExpiresAt: new Date(NOW + 30 * 86_400_000).toISOString(),
    },
  };
}
const unauthenticated = () => new ApiClientError('UNAUTHENTICATED', 'Session expired.', 401);
const offline = () => new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.');

function setup(options: {
  handler: (req: ApiRequest<unknown>) => Promise<unknown>;
  stored?: string | null;
  onSignedOut?: SessionDeps['onSignedOut'];
  device?: ReturnType<typeof fakeDevice>;
}) {
  const device = options.device ?? fakeDevice();
  let stored = options.stored ?? null;
  const manager = createSessionManager({
    request: jest.fn(options.handler) as SessionDeps['request'],
    storage: {
      load: async () => stored,
      save: async (token) => {
        stored = token;
      },
      clear: async () => {
        stored = null;
      },
    },
    device: () => undefined,
    now: () => NOW,
    allowPreview: false,
    onSignedOut: options.onSignedOut ?? (() => clearPhotoCaches(device.fs)),
  });
  return { manager, device, stored: () => stored };
}

beforeEach(() => {
  issued = 0;
});

describe('every sign-out deletes the three photo cache folders', () => {
  it('manual sign-out', async () => {
    const { manager, device } = setup({
      handler: async (req) => (req.path === '/api/v1/auth/logout' ? undefined : sessionResponse()),
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    expect(device.photosLeft()).toEqual(PHOTO_FOLDERS); // signing in keeps them

    await manager.signOut();
    expect(manager.getState()).toEqual({ status: 'signedOut' });
    expect(device.photosLeft()).toEqual([]);
    for (const path of KEPT) expect(device.present.has(path)).toBe(true);
  });

  it('manual sign-out while offline', async () => {
    const { manager, device } = setup({
      handler: async (req) => {
        if (req.path === '/api/v1/auth/logout') throw offline();
        return sessionResponse();
      },
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await manager.signOut();
    expect(manager.getState().status).toBe('signedOut');
    expect(device.photosLeft()).toEqual([]);
  });

  it('session expiry: the server rejects the refresh during a request', async () => {
    let refreshes = 0;
    const { manager, device, stored } = setup({
      handler: async (req) => {
        if (req.path === '/api/v1/auth/login') return sessionResponse();
        if (req.path === '/api/v1/auth/refresh') {
          refreshes += 1;
          throw unauthenticated();
        }
        throw unauthenticated(); // the access token is no longer accepted
      },
    });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await expect(
      manager.authorized({ method: 'GET', path: '/api/v1/me', schema: null }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    expect(refreshes).toBe(1);
    expect(manager.getState()).toEqual({ status: 'signedOut', notice: SESSION_ENDED });
    expect(stored()).toBeNull();
    expect(device.photosLeft()).toEqual([]);
    for (const path of KEPT) expect(device.present.has(path)).toBe(true);
  });

  it('session expiry at launch: the stored session is no longer valid', async () => {
    const { manager, device } = setup({
      stored: 'stored-refresh-token'.padEnd(43, 'x'),
      handler: async () => {
        throw unauthenticated();
      },
    });
    await manager.bootstrap();
    expect(manager.getState()).toEqual({ status: 'signedOut', notice: SESSION_ENDED });
    expect(device.photosLeft()).toEqual([]);
  });

  it('a request with no session left on the phone', async () => {
    const { manager, device } = setup({ handler: async () => sessionResponse() });
    await expect(
      manager.authorized({ method: 'GET', path: '/api/v1/me', schema: null }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(manager.getState().status).toBe('signedOut');
    expect(device.photosLeft()).toEqual([]);
  });

  it('the session ended by the app (account deleted, password reset)', async () => {
    const { manager, device } = setup({ handler: async () => sessionResponse() });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    await manager.endSession('This account has been deleted.');
    expect(manager.getState()).toEqual({
      status: 'signedOut',
      notice: 'This account has been deleted.',
    });
    expect(device.photosLeft()).toEqual([]);
  });
});

describe('sign-out clean-up', () => {
  it('finishes before the signed-out screen shows', async () => {
    const { manager, device } = setup({ handler: async () => sessionResponse() });
    await manager.signIn({ email: USER.email, password: 'correct horse battery' });
    const leftWhenSignedOut: string[][] = [];
    manager.subscribe(() => {
      if (manager.getState().status === 'signedOut') leftWhenSignedOut.push(device.photosLeft());
    });
    await manager.endSession();
    expect(leftWhenSignedOut).toEqual([[]]);
  });

  it('does not run when the session is kept: offline at launch, or signing in', async () => {
    const onSignedOut = jest.fn(async () => undefined);
    const { manager } = setup({
      stored: 'stored-refresh-token'.padEnd(43, 'x'),
      handler: async () => {
        throw offline();
      },
      onSignedOut,
    });
    await manager.bootstrap();
    expect(manager.getState().status).toBe('unreachable');
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  it('never stops a sign-out when it fails', async () => {
    for (const onSignedOut of [
      async () => {
        throw new Error('disk error');
      },
      () => {
        throw new Error('thrown synchronously');
      },
    ] as SessionDeps['onSignedOut'][]) {
      const { manager, stored } = setup({ handler: async () => sessionResponse(), onSignedOut });
      await manager.signIn({ email: USER.email, password: 'correct horse battery' });
      await expect(manager.endSession(SESSION_ENDED)).resolves.toBeUndefined();
      expect(manager.getState()).toEqual({ status: 'signedOut', notice: SESSION_ENDED });
      expect(stored()).toBeNull();
    }
  });
});

describe('clearPhotoCaches', () => {
  it('deletes only the three folders in the cache directory', async () => {
    const device = fakeDevice();
    expect(await clearPhotoCaches(device.fs)).toEqual({
      cleared: ['Camera', 'ImagePicker', 'ImageManipulator'],
      failed: [],
    });
    expect([...device.present].sort()).toEqual([...KEPT].sort());
  });

  it('is safe when the folders are missing or already deleted', async () => {
    const device = fakeDevice();
    await clearPhotoCaches(device.fs);
    expect(await clearPhotoCaches(device.fs)).toEqual({ cleared: [], failed: [] });
    expect([...device.present].sort()).toEqual([...KEPT].sort());
  });

  it('keeps going when one folder cannot be deleted', async () => {
    const device = fakeDevice({ locked: ['cache/ImagePicker'] });
    expect(await clearPhotoCaches(device.fs)).toEqual({
      cleared: ['Camera', 'ImageManipulator'],
      failed: ['ImagePicker'],
    });
    expect(device.photosLeft()).toEqual(['cache/ImagePicker']);
  });

  it('does nothing when there is no native file system', async () => {
    await expect(
      clearPhotoCaches(() => {
        throw new Error('native module missing');
      }),
    ).resolves.toEqual({ cleared: [], failed: [] });
  });
});
