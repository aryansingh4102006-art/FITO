/**
 * useLocalDeletions: reads of the deletion list can finish out of order (a slow read started
 * before a check, a fast one after it). Only the latest read started may be shown.
 */
import { act, renderHook } from '@testing-library/react-native';
import type { AccountDeletion, LocalDeletion } from '@/lib/account/delete-account';
import { useLocalDeletions } from '../hooks';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-crypto', () => ({ getRandomBytes: jest.fn() }));

const A = 'a'.repeat(24);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const item = (serverStatus: LocalDeletion['serverStatus']): LocalDeletion => ({
  userId: A,
  requestedAt: '2026-12-24T09:00:00.000Z',
  serverStatus,
  signedIn: false,
  receiptExpired: false,
});

/** A deletion module whose reads finish only when the test says so, in any order. */
function fakeDeletion() {
  const reads: ReturnType<typeof deferred<LocalDeletion[]>>[] = [];
  const listeners = new Set<() => void>();
  const deletion = {
    localDeletions: jest.fn(() => {
      const read = deferred<LocalDeletion[]>();
      reads.push(read);
      return read.promise;
    }),
    settledDeletions: jest.fn(() => []),
    subscribe: jest.fn((listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  } as unknown as AccountDeletion;
  return { deletion, reads, listeners, notify: () => listeners.forEach((l) => l()) };
}

beforeEach(() => {
  jest.useRealTimers();
});

describe('useLocalDeletions', () => {
  it('an older read that finishes last never replaces a newer result', async () => {
    const f = fakeDeletion();
    const { result } = await renderHook(() => useLocalDeletions(f.deletion));
    expect(f.reads).toHaveLength(1); // the first read (slow: still unanswered)

    // A check finished: subscribers are told, and a second read starts and finishes first.
    await act(async () => f.notify());
    expect(f.reads).toHaveLength(2);
    await act(async () => f.reads[1]?.resolve([item('not_found')]));
    expect(result.current.items).toEqual([item('not_found')]);

    // The first, older read finishes now with what was true before the check: ignored.
    await act(async () => f.reads[0]?.resolve([item('unknown')]));
    expect(result.current.items).toEqual([item('not_found')]);
  });

  it('an older subscription read cannot overwrite a newer reload', async () => {
    const f = fakeDeletion();
    const { result } = await renderHook(() => useLocalDeletions(f.deletion));
    await act(async () => f.reads[0]?.resolve([item('unchecked')]));

    await act(async () => f.notify()); // read 2: slow
    let reloaded!: Promise<void>;
    await act(async () => {
      reloaded = result.current.reload(); // read 3: newer
    });
    await act(async () => {
      f.reads[2]?.resolve([item('pending')]);
      await reloaded;
    });
    await act(async () => f.reads[1]?.resolve([item('unknown')]));
    expect(result.current.items).toEqual([item('pending')]);
  });

  it('stops listening on unmount, and a read finishing after it changes nothing', async () => {
    const f = fakeDeletion();
    const { result, unmount } = await renderHook(() => useLocalDeletions(f.deletion));
    expect(f.listeners.size).toBe(1);
    await unmount();
    expect(f.listeners.size).toBe(0);
    await act(async () => f.reads[0]?.resolve([item('pending')]));
    expect(result.current.items).toBeNull();
  });
});
