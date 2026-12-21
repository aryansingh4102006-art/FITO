import type { MeResponse } from '@fito/shared';
import { ApiClientError } from '@/lib/api/client';
import { createMeStore, type MeStoreDeps } from '@/lib/account/me';
import type { SessionState } from '@/lib/auth/session';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const userFor = (id: string, onboardingCompleted = true) => ({
  id,
  email: `${id}@example.com`,
  emailVerified: true,
  onboardingCompleted,
  createdAt: '2026-12-01T00:00:00.000Z',
});

function meFor(id: string, kcal = 2400): MeResponse {
  return {
    user: userFor(id),
    profile: null,
    fitness: null,
    diet: null,
    preferences: { units: 'metric' },
    consents: { healthData: null },
    targets: {
      effectiveFrom: '2026-12-19',
      method: 'calculated',
      kcal,
      proteinG: 150,
      carbsG: 280,
      fatG: 70,
      inputs: null,
    },
  };
}

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);

function setup() {
  let sessionState: SessionState = { status: 'signedIn', user: userFor(A, false) };
  const sessionListeners = new Set<() => void>();
  const authorized = jest.fn();
  const onUser = jest.fn();
  const store = createMeStore({
    authorized: authorized as unknown as MeStoreDeps['authorized'],
    getSession: () => sessionState,
    subscribeSession: (l) => {
      sessionListeners.add(l);
      return () => sessionListeners.delete(l);
    },
    onUser,
  });
  const setSession = (next: SessionState) => {
    sessionState = next;
    sessionListeners.forEach((l) => l());
  };
  setSession(sessionState); // the store learns the current owner
  return { store, authorized, onUser, setSession };
}

describe('me store', () => {
  it('loads /me and passes the user to the session', async () => {
    const { store, authorized, onUser } = setup();
    authorized.mockResolvedValue(meFor(A));
    await store.load();
    expect(authorized).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', path: '/api/v1/me' }),
    );
    expect(store.getState()).toEqual({ status: 'ready', me: meFor(A) });
    expect(onUser).toHaveBeenCalledWith(meFor(A).user);
  });

  it('reports a readable error when loading fails, and keeps old data on a failed refresh', async () => {
    const { store, authorized } = setup();
    authorized.mockRejectedValueOnce(
      new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.'),
    );
    await store.load();
    expect(store.getState()).toEqual({
      status: 'error',
      message: 'Could not reach the FITO server. Check your connection and try again.',
    });

    authorized.mockResolvedValueOnce(meFor(A));
    await store.load();
    authorized.mockRejectedValueOnce(new ApiClientError('NETWORK_ERROR', 'offline'));
    await store.load();
    expect(store.getState()).toEqual({ status: 'ready', me: meFor(A) });
  });

  it('sends updates with PATCH and can defer the session update until commit', async () => {
    const { store, authorized, onUser } = setup();
    authorized.mockResolvedValue(meFor(A, 2600));
    const me = await store.update({ preferences: { units: 'imperial' } }, { syncUser: false });
    expect(authorized).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'PATCH',
        path: '/api/v1/me',
        body: { preferences: { units: 'imperial' } },
      }),
    );
    expect(store.getState()).toEqual({ status: 'ready', me });
    expect(onUser).not.toHaveBeenCalled();
    store.commit(me);
    expect(onUser).toHaveBeenCalledWith(me.user);
  });

  it('propagates update failures without changing state', async () => {
    const { store, authorized } = setup();
    authorized.mockRejectedValue(new ApiClientError('FORBIDDEN', 'Consent needed.', 403));
    await expect(store.update({ preferences: { units: 'metric' } })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(store.getState()).toEqual({ status: 'idle' });
  });

  it('forgets everything on sign-out or when another account signs in', async () => {
    const { store, authorized, setSession } = setup();
    authorized.mockResolvedValue(meFor(A));
    await store.load();

    setSession({ status: 'signedOut' });
    expect(store.getState()).toEqual({ status: 'idle' });

    setSession({ status: 'signedIn', user: userFor(B) });
    expect(store.getState()).toEqual({ status: 'idle' });
  });

  it("drops a response that arrives after the account changed (never shows A's data to B)", async () => {
    const { store, authorized, setSession } = setup();
    let resolve!: (me: MeResponse) => void;
    authorized.mockReturnValue(new Promise<MeResponse>((r) => (resolve = r)));
    const pending = store.load();
    setSession({ status: 'signedIn', user: userFor(B) });
    resolve(meFor(A));
    await pending;
    expect(store.getState()).toEqual({ status: 'idle' });
  });
});
