import type { FoodDay } from '@fito/shared';
import { ApiClientError } from '@/lib/api/client';
import type { SessionState } from '@/lib/auth/session';
import { createDiaryStore } from '@/lib/nutrition/diary';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const empty = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
const dayOf = (date: string, kcal = 0): FoodDay => ({
  date,
  totals: { ...empty, kcal },
  meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
});

const userFor = (id: string) => ({
  id,
  email: `${id}@example.com`,
  emailVerified: true,
  onboardingCompleted: true,
  createdAt: '2026-12-01T00:00:00.000Z',
});

function setup() {
  let sessionState: SessionState = { status: 'signedIn', user: userFor('a'.repeat(24)) };
  const listeners = new Set<() => void>();
  const api = {
    getDay: jest.fn<Promise<FoodDay>, [string]>(),
    deleteEntry: jest.fn<Promise<FoodDay>, [string]>(),
  };
  const store = createDiaryStore({
    api,
    getSession: () => sessionState,
    subscribeSession: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  });
  const switchTo = (next: SessionState) => {
    sessionState = next;
    listeners.forEach((l) => l());
  };
  return { store, api, switchTo };
}

describe('diary store', () => {
  it('loads a day and keeps showing it while refreshing', async () => {
    const { store, api } = setup();
    api.getDay.mockResolvedValueOnce(dayOf('2026-12-20', 500));
    const loading = store.load('2026-12-20');
    expect(store.getDay('2026-12-20')).toEqual({ status: 'loading' });
    await loading;
    expect(store.getDay('2026-12-20')).toMatchObject({ status: 'ready', refreshing: false });

    let resolve: (d: FoodDay) => void = () => undefined;
    api.getDay.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const refresh = store.load('2026-12-20');
    expect(store.getDay('2026-12-20')).toMatchObject({ status: 'ready', refreshing: true });
    resolve(dayOf('2026-12-20', 900));
    await refresh;
    const state = store.getDay('2026-12-20');
    expect(state.status === 'ready' && state.day.totals.kcal).toBe(900);
  });

  it('reports a failed first load, but keeps old data when a refresh fails', async () => {
    const { store, api } = setup();
    api.getDay.mockRejectedValueOnce(
      new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.'),
    );
    await store.load('2026-12-19');
    expect(store.getDay('2026-12-19')).toMatchObject({ status: 'error' });

    api.getDay.mockResolvedValueOnce(dayOf('2026-12-19', 300));
    await store.load('2026-12-19');
    api.getDay.mockRejectedValueOnce(new ApiClientError('TIMEOUT', 'Too slow.'));
    await store.load('2026-12-19');
    expect(store.getDay('2026-12-19')).toMatchObject({ status: 'ready', refreshing: false });
  });

  it('adopts days returned by writes', async () => {
    const { store, api } = setup();
    store.apply(dayOf('2026-12-20', 700));
    expect(store.getDay('2026-12-20')).toMatchObject({ status: 'ready' });
    api.deleteEntry.mockResolvedValueOnce(dayOf('2026-12-20', 200));
    await store.deleteEntry('e1');
    const state = store.getDay('2026-12-20');
    expect(state.status === 'ready' && state.day.totals.kcal).toBe(200);
  });

  it("forgets one account's diary when another signs in, and drops late answers", async () => {
    const { store, api, switchTo } = setup();
    store.apply(dayOf('2026-12-20', 700));
    let resolve: (d: FoodDay) => void = () => undefined;
    api.getDay.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const late = store.load('2026-12-21');

    switchTo({ status: 'signedIn', user: userFor('b'.repeat(24)) });
    expect(store.getDay('2026-12-20')).toEqual({ status: 'idle' });
    resolve(dayOf('2026-12-21', 999));
    await late;
    expect(store.getDay('2026-12-21')).toEqual({ status: 'idle' });
  });
});
