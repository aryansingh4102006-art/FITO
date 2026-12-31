/**
 * The Delete account screen, the local-data screen and the welcome screen's notices, driving the
 * real deletion module (real markers and receipt vault on in-memory storage). Only the server
 * (`authorized` and the status check) and the workout store's state are stand-ins.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { BackHandler, Keyboard, Platform, ScrollView, TextInput } from 'react-native';
import {
  ACCOUNT_DELETED_NOTICE,
  DELETION_MESSAGES,
  KEEP_MESSAGES,
  createAccountDeletion,
  type DeletionStatus,
} from '@/lib/account/delete-account';
import { DELETION_MARKERS_FILE, createDeletionMarkers } from '@/lib/account/deletion-markers';
import { createMemoryReceiptVault, newDeletionReceipt } from '@/lib/account/deletion-receipts';
import { ApiClientError, type ApiRequest } from '@/lib/api/client';
import type { SessionState } from '@/lib/auth/session';
import type { ActiveWorkoutState } from '@/lib/training/active-workout';
import { formatLongDate } from '@/lib/dates';
import { byTestId, topSpacing } from '@/test/layout';
import { createMemoryStorage } from '@/lib/training/storage';
import { WelcomeScreen } from '@/features/auth';
import { renderScreen } from '@/test/render';
import { DeleteAccountScreen, LocalDataScreen, PendingDeletionNotice } from '..';
import {
  KEPT_MESSAGE,
  SETTLED_MESSAGE,
  SIGN_OUT_TO_REMOVE,
} from '../components/PendingDeletionNotice';
import { DELETED_ITEMS } from '../screens/DeleteAccountScreen';
import { LOCAL_DATA_MESSAGES } from '../screens/LocalDataScreen';

jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-crypto', () => ({ getRandomBytes: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

let mockWorkouts: ActiveWorkoutState = {
  status: 'ready',
  active: null,
  pending: [],
  syncing: false,
};
jest.mock('@/lib/training/active-workout', () => ({
  ...jest.requireActual('@/lib/training/active-workout'),
  useActiveWorkout: () => mockWorkouts,
}));

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-24T09:00:00.000Z');
const PASSWORD = 'correct horse battery';
const WRONG_PASSWORD = 'That password is incorrect.';
const INCOMPLETE =
  "We couldn't finish deleting your account. It is locked and can no longer be used. Sign in again later to finish deleting it.";
/** Server-deletion wording that must never appear unless the server confirmed it. */
const DELETED_CLAIM = /account has been deleted|server confirmed/i;

const queued = (clientId: string) => [{ request: { clientId }, error: null }];
const UNRELATED = { 'unrelated-setting': { keep: true } };

let receiptsMade = 0;
const testReceipt = () => {
  receiptsMade += 1;
  return newDeletionReceipt((n) => new Uint8Array(n).fill(receiptsMade));
};

const apiError = (code: string, message: string, status: number, retryAfter?: number) =>
  new ApiClientError(code as ApiClientError['code'], message, status, undefined, retryAfter);
const offline = () => new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** A phone with A's queued workout, B's files and an unrelated file, and a scripted server. */
function world(
  options: {
    signedInAs?: string | null;
    files?: Record<string, unknown>;
    receipts?: Record<string, string>;
  } = {},
) {
  const files = createMemoryStorage({
    [`pending-workouts-${A}`]: queued('a-queued'),
    [`active-workout-${B}`]: { clientId: 'b-active' },
    [`pending-workouts-${B}`]: queued('b-queued'),
    ...UNRELATED,
    ...options.files,
  });
  const signedInAs = options.signedInAs === undefined ? A : options.signedInAs;
  let session: SessionState = signedInAs
    ? {
        status: 'signedIn',
        user: {
          id: signedInAs,
          email: 'ada@example.com',
          emailVerified: true,
          onboardingCompleted: true,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      }
    : { status: 'signedOut' };
  const clock = { now: NOW };
  const server = {
    /** What POST /me/delete does. Default: deletes and confirms. */
    onDelete: jest.fn<Promise<unknown>, [ApiRequest<unknown>]>(async () => ({ deleted: true })),
    /** Whether the session still exists (GET /me). */
    sessionValid: true,
    status: jest.fn<Promise<DeletionStatus>, [string]>(async () => 'pending'),
  };
  const deleteRequests: ApiRequest<unknown>[] = [];
  const endSession = jest.fn(async (notice?: string) => {
    session = notice ? { status: 'signedOut', notice } : { status: 'signedOut' };
  });
  const vault = createMemoryReceiptVault(options.receipts);
  const markers = createDeletionMarkers(files, () => clock.now);
  const deletion = createAccountDeletion({
    authorized: (async (req: ApiRequest<unknown>) => {
      if (req.path === '/api/v1/me/delete') {
        deleteRequests.push(req);
        return server.onDelete(req);
      }
      if (req.path === '/api/v1/me') {
        if (server.sessionValid) return undefined;
        await endSession(); // the refresh was refused: the session manager signs out
        throw apiError('UNAUTHENTICATED', 'Your session has ended.', 401);
      }
      throw new Error(`unexpected ${req.path}`);
    }) as never,
    getSession: () => session,
    endSession,
    workouts: {
      getState: () => mockWorkouts,
      forgetAccount: async (userId) => {
        if (session.status === 'signedIn' && session.user.id === userId)
          throw new Error('Sign the account out before forgetting it.');
        await files.remove(`active-workout-${userId}`);
        await files.remove(`pending-workouts-${userId}`);
      },
    },
    markers,
    receipts: vault,
    newReceipt: testReceipt,
    checkDeletion: (receipt) => server.status(receipt),
    now: () => clock.now,
  });
  const filesOf = (id: string) =>
    [`active-workout-${id}`, `pending-workouts-${id}`].filter((name) => files.data.has(name));
  const expectOthersKept = () => {
    expect(filesOf(B)).toEqual([`active-workout-${B}`, `pending-workouts-${B}`]);
    expect(files.data.get('unrelated-setting')).toBe(JSON.stringify({ keep: true }));
  };
  return {
    files,
    vault,
    markers,
    server,
    clock,
    deletion,
    deleteRequests,
    endSession,
    session: () => session,
    filesOf,
    expectOthersKept,
  };
}
type World = ReturnType<typeof world>;

const at = (days: number) => new Date(NOW - days * DAY).toISOString();
/** A phone that asked for A's deletion `daysAgo` without confirmation, signed out. */
function pendingWorld(daysAgo = 1, extra: Parameters<typeof world>[0] = {}) {
  const receipt = testReceipt();
  return {
    receipt,
    w: world({
      signedInAs: null,
      receipts: { [A]: receipt },
      ...extra,
      files: {
        [DELETION_MARKERS_FILE]: [{ userId: A, requestedAt: at(daysAgo), confirmed: false }],
        ...extra.files,
      },
    }),
  };
}

beforeEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  receiptsMade = 0;
  mockWorkouts = { status: 'ready', active: null, pending: [], syncing: false };
});

async function renderDelete(w: World) {
  const onBack = jest.fn();
  const onOpenPolicy = jest.fn();
  await renderScreen(
    <DeleteAccountScreen onBack={onBack} onOpenPolicy={onOpenPolicy} deletion={w.deletion} />,
  );
  return { onBack, onOpenPolicy };
}

async function fillForm(password = PASSWORD, confirm = 'DELETE') {
  await fireEvent.changeText(screen.getByTestId('delete-password'), password);
  await fireEvent.changeText(screen.getByTestId('delete-confirm'), confirm);
}

/** Fills the form, presses delete and confirms in the dialog. */
async function deleteViaScreen(password?: string) {
  await fillForm(password);
  await fireEvent.press(screen.getByTestId('delete-submit'));
  await fireEvent.press(await screen.findByTestId('delete-dialog-confirm'));
}

const sentReceipt = (w: World, i = 0) =>
  (w.deleteRequests[i]?.body as { receipt?: string } | undefined)?.receipt;

describe('Delete account screen', () => {
  it('explains what is deleted permanently, and links to what is kept', async () => {
    const w = world();
    const { onOpenPolicy, onBack } = await renderDelete(w);
    expect(screen.getByText('This permanently deletes your FITO account')).toBeTruthy();
    for (const item of DELETED_ITEMS) expect(screen.getByText(item)).toBeTruthy();
    expect(screen.getByText(/cannot be restored/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('delete-policy'));
    expect(onOpenPolicy).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('delete-cancel'));
    expect(onBack).toHaveBeenCalled();
  });

  it('needs the password and DELETE typed exactly, before even asking to confirm', async () => {
    const w = world();
    await renderDelete(w);
    await fireEvent.press(screen.getByTestId('delete-submit'));
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(screen.getByText('Type DELETE in capital letters to confirm.')).toBeTruthy();
    await fillForm(PASSWORD, 'delete');
    await fireEvent.press(screen.getByTestId('delete-submit'));
    expect(screen.queryByTestId('delete-dialog')).toBeNull();
    expect(w.deleteRequests).toHaveLength(0);
  });

  it('cancelling the final confirmation sends nothing', async () => {
    const w = world();
    await renderDelete(w);
    await fillForm();
    await fireEvent.press(screen.getByTestId('delete-submit'));
    await fireEvent.press(await screen.findByTestId('delete-dialog-cancel'));
    expect(screen.queryByTestId('delete-dialog')).toBeNull();
    expect(w.deleteRequests).toHaveLength(0);
  });

  it('confirmed deletion: success only after the server says so, then this account is cleared', async () => {
    const w = world();
    await renderDelete(w);
    await deleteViaScreen();
    expect(await screen.findByTestId('delete-success')).toBeTruthy();
    expect(screen.getByText('Your FITO account has been deleted')).toBeTruthy();
    expect(w.deleteRequests[0]?.body).toMatchObject({ password: PASSWORD, confirm: 'DELETE' });
    expect(w.endSession).toHaveBeenCalledWith(ACCOUNT_DELETED_NOTICE);
    expect(w.filesOf(A)).toEqual([]);
    expect(await w.markers.list()).toEqual([]);
    expect(w.vault.data.size).toBe(0);
    w.expectOthersKept();
  });

  it('a wrong password says so, clears the field and deletes nothing', async () => {
    const w = world();
    w.server.onDelete.mockRejectedValue(apiError('FORBIDDEN', WRONG_PASSWORD, 403));
    await renderDelete(w);
    await deleteViaScreen('not my password');
    expect(await screen.findByText(WRONG_PASSWORD)).toBeTruthy();
    expect(screen.getByTestId('delete-password').props.value).toBe('');
    expect(screen.queryByText(DELETED_CLAIM)).toBeNull();
    expect(w.session().status).toBe('signedIn');
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
    expect(await w.markers.list()).toEqual([]);
  });

  it.each([
    ['offline', offline()],
    ['timed out', new ApiClientError('TIMEOUT', 'The server took too long to respond.')],
    ['a server error', apiError('INTERNAL_ERROR', 'Something went wrong.', 500)],
  ])('%s: no success, everything kept, and a retry reuses the receipt', async (_, error) => {
    const w = world();
    w.server.onDelete.mockRejectedValueOnce(error);
    await renderDelete(w);
    await deleteViaScreen();
    expect(await screen.findByText(new RegExp(DELETION_MESSAGES.unknown))).toBeTruthy();
    expect(screen.queryByText(DELETED_CLAIM)).toBeNull();
    expect(w.session().status).toBe('signedIn');
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
    expect((await w.markers.list())[0]).toMatchObject({ userId: A, confirmed: false });
    expect(await w.vault.load(A)).toBe(sentReceipt(w));

    // The form keeps its values: the same request can be sent again.
    await fireEvent.press(screen.getByTestId('delete-submit'));
    await fireEvent.press(await screen.findByTestId('delete-dialog-confirm'));
    expect(await screen.findByTestId('delete-success')).toBeTruthy();
    expect(sentReceipt(w, 1)).toBe(sentReceipt(w, 0));
  });

  it('rate-limited: says when to try again, deletes nothing', async () => {
    const w = world();
    w.server.onDelete.mockRejectedValue(
      apiError('RATE_LIMITED', 'Too many attempts. Try again in 15 minutes.', 429, 900),
    );
    await renderDelete(w);
    await deleteViaScreen();
    expect(await screen.findByText(/Try again in 15 minutes/)).toBeTruthy();
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
  });

  it('503 after the account was locked: signs out with the reason; files and receipt stay', async () => {
    const w = world();
    w.server.onDelete.mockImplementation(async () => {
      w.server.sessionValid = false; // the server revoked every session
      throw apiError('SERVICE_UNAVAILABLE', INCOMPLETE, 503);
    });
    await renderDelete(w);
    await deleteViaScreen();
    await waitFor(() => expect(w.session()).toEqual({ status: 'signedOut', notice: INCOMPLETE }));
    expect(screen.queryByTestId('delete-success')).toBeNull();
    expect(screen.queryByText(DELETED_CLAIM)).toBeNull();
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
    expect(await w.vault.load(A)).toBe(sentReceipt(w));
  });

  it('the answer was lost after the server deleted the account: the receipt confirms it', async () => {
    const w = world();
    w.server.onDelete.mockImplementation(async () => {
      w.server.sessionValid = false;
      throw offline();
    });
    w.server.status.mockResolvedValue('deleted');
    await renderDelete(w);
    await deleteViaScreen();
    expect(await screen.findByTestId('delete-success')).toBeTruthy();
    expect(w.server.status).toHaveBeenCalledWith(sentReceipt(w));
    expect(w.filesOf(A)).toEqual([]);
    w.expectOthersKept();
  });

  it.each(['pending', 'not_found'] as const)(
    'the answer was lost and the receipt says %s: no success, files kept',
    async (status) => {
      const w = world();
      w.server.onDelete.mockImplementation(async () => {
        w.server.sessionValid = false;
        throw offline();
      });
      w.server.status.mockResolvedValue(status);
      await renderDelete(w);
      await deleteViaScreen();
      await waitFor(() =>
        expect(w.session()).toEqual({
          status: 'signedOut',
          notice: DELETION_MESSAGES.sessionEnded,
        }),
      );
      expect(screen.queryByTestId('delete-success')).toBeNull();
      expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
      expect(await w.vault.load(A)).toBe(sentReceipt(w));
    },
  );

  it('warns about workouts not yet uploaded and needs them acknowledged', async () => {
    mockWorkouts = {
      status: 'ready',
      active: {} as never,
      pending: queued('a-queued') as never,
      syncing: false,
    };
    const w = world();
    await renderDelete(w);
    expect(screen.getByText("2 workouts not on FITO's server yet")).toBeTruthy();
    expect(screen.getByText(/a workout in progress and 1 finished workout waiting/)).toBeTruthy();
    await fillForm();
    await fireEvent.press(screen.getByTestId('delete-submit'));
    expect(
      screen.getByText('Confirm that you understand these workouts will be lost.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('delete-dialog')).toBeNull();

    await fireEvent.press(screen.getByTestId('delete-unsynced-ack'));
    await fireEvent.press(screen.getByTestId('delete-submit'));
    await fireEvent.press(await screen.findByTestId('delete-dialog-confirm'));
    expect(await screen.findByTestId('delete-success')).toBeTruthy();
  });

  it('asks again when another workout becomes unsynced after the box was ticked', async () => {
    mockWorkouts = { status: 'ready', active: {} as never, pending: [], syncing: false };
    const w = world();
    const view = await renderDelete(w);
    expect(view).toBeTruthy();
    await fireEvent.press(screen.getByTestId('delete-unsynced-ack'));
    await fillForm();
    // A queued upload appears before the request is sent.
    mockWorkouts = { ...mockWorkouts, pending: queued('later') as never };
    await fireEvent.press(screen.getByTestId('delete-submit'));
    await fireEvent.press(await screen.findByTestId('delete-dialog-confirm'));
    expect(await screen.findByText(/Another workout is waiting to upload/)).toBeTruthy();
    expect(w.deleteRequests).toHaveLength(0);
  });

  it('while workout files are still being read, nothing is sent', async () => {
    mockWorkouts = { status: 'loading', active: null, pending: [], syncing: false };
    const w = world();
    await renderDelete(w);
    expect(screen.getByTestId('delete-unsynced-checking')).toBeTruthy();
    await fillForm();
    await fireEvent.press(screen.getByTestId('delete-submit'));
    expect(screen.getByTestId('delete-info')).toBeTruthy();
    expect(w.deleteRequests).toHaveLength(0);
  });

  it('double taps send one request, and the screen shows the deletion is under way', async () => {
    const w = world();
    const answer = deferred<unknown>();
    w.server.onDelete.mockImplementation(() => answer.promise);
    await renderDelete(w);
    await fillForm();
    await fireEvent.press(screen.getByTestId('delete-submit'));
    const confirm = await screen.findByTestId('delete-dialog-confirm');
    await fireEvent.press(confirm);
    await fireEvent.press(confirm);
    expect(await screen.findByTestId('delete-progress')).toBeTruthy();
    // The button is busy: another press opens nothing.
    await fireEvent.press(screen.getByTestId('delete-submit'));
    expect(screen.queryByTestId('delete-dialog')).toBeNull();
    await act(async () => answer.resolve({ deleted: true }));
    expect(await screen.findByTestId('delete-success')).toBeTruthy();
    expect(w.deleteRequests).toHaveLength(1);
  });

  it('Android Back, the header back and Keep my account do nothing while the request runs', async () => {
    type Handler = Parameters<typeof BackHandler.addEventListener>[1];
    const handlers: Handler[] = [];
    const removed: Handler[] = [];
    const real = BackHandler.addEventListener;
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, handler) => {
      handlers.push(handler);
      const sub = real(event, handler);
      return { remove: () => (removed.push(handler), sub.remove()) };
    });
    const w = world();
    const answer = deferred<unknown>();
    w.server.onDelete.mockImplementation(() => answer.promise);
    const { onBack } = await renderDelete(w);
    await deleteViaScreen();
    expect(await screen.findByTestId('delete-progress')).toBeTruthy();

    const blocking = handlers.at(-1);
    expect(blocking?.({} as never)).toBe(true); // Back is consumed: the screen stays
    await fireEvent.press(screen.getByTestId('header-back'));
    await fireEvent.press(screen.getByTestId('delete-cancel'));
    expect(onBack).not.toHaveBeenCalled();

    await act(async () => answer.resolve({ deleted: true }));
    expect(await screen.findByTestId('delete-success')).toBeTruthy();
    expect(removed).toContain(blocking); // released once the answer is in
    spy.mockRestore();
  });

  it('after a refusal, Back works again', async () => {
    const w = world();
    w.server.onDelete.mockRejectedValue(apiError('FORBIDDEN', WRONG_PASSWORD, 403));
    const { onBack } = await renderDelete(w);
    await deleteViaScreen();
    expect(await screen.findByText(WRONG_PASSWORD)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('header-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

const STATUS_TEXT = {
  unchecked: "FITO hasn't checked this deletion with its server yet.",
  unknown: "FITO couldn't reach its server to check this deletion yet.",
  pending: "FITO's server is still finishing this deletion.",
  signedIn: "This is the account you're signed in to.",
};

async function renderLocal(w: World) {
  await renderScreen(<LocalDataScreen deletion={w.deletion} />);
}

describe("Remove this phone's local workout data", () => {
  it('explains each unconfirmed deletion honestly, including an expired receipt', async () => {
    const files = {
      [DELETION_MARKERS_FILE]: [
        { userId: A, requestedAt: at(40), confirmed: false },
        { userId: B, requestedAt: at(2), confirmed: false },
      ],
    };
    const w = world({ signedInAs: null, files });
    await renderLocal(w);
    expect(await screen.findByText(/More than 30 days have passed/)).toBeTruthy();
    // Not asked yet in this app run: never described as a failed connection.
    expect(screen.getByText(new RegExp(STATUS_TEXT.unchecked))).toBeTruthy();
    expect(screen.queryByText(/couldn't reach its server/)).toBeNull();
    expect(screen.queryByText(DELETED_CLAIM)).toBeNull();
  });

  it('checking again with pending, not_found or an expired receipt removes nothing', async () => {
    for (const [status, days] of [
      ['pending', 1],
      ['not_found', 1],
      ['not_found', 40],
    ] as const) {
      const { w } = pendingWorld(days);
      w.server.status.mockResolvedValue(status);
      await renderLocal(w);
      await fireEvent.press(await screen.findByTestId('local-data-check'));
      expect(await screen.findByText(LOCAL_DATA_MESSAGES.stillWaiting)).toBeTruthy();
      expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
      expect(await w.markers.list()).toHaveLength(1);
      expect(w.vault.data.size).toBe(1);
      await screen.unmount();
    }
  });

  it("removes only that account's workouts, marker and receipt, after explicit confirmation", async () => {
    const { w } = pendingWorld(40);
    await renderLocal(w);
    await fireEvent.press(await screen.findByTestId('local-data-remove-0'));
    const message = screen.getByTestId('local-data-dialog-message');
    expect(message.props.children).toMatch(/does NOT delete your FITO account/);
    expect(message.props.children).toMatch(/cannot be undone/);

    // Cancelling changes nothing.
    await fireEvent.press(screen.getByTestId('local-data-dialog-cancel'));
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);

    await fireEvent.press(screen.getByTestId('local-data-remove-0'));
    await fireEvent.press(screen.getByTestId('local-data-dialog-confirm'));
    expect(await screen.findByText(LOCAL_DATA_MESSAGES.removed)).toBeTruthy();
    expect(w.filesOf(A)).toEqual([]);
    expect(await w.markers.list()).toEqual([]);
    expect(w.vault.data.size).toBe(0);
    w.expectOthersKept();
    // The server was not asked or told anything, and nothing claims the account was deleted.
    expect(w.server.status).not.toHaveBeenCalled();
    expect(w.deleteRequests).toHaveLength(0);
    expect(screen.queryByText(DELETED_CLAIM)).toBeNull();
    expect(await screen.findByTestId('local-data-empty')).toBeTruthy();
  });

  it('never lists or touches the account that is signed in', async () => {
    const w = world({
      signedInAs: B,
      files: {
        [DELETION_MARKERS_FILE]: [
          { userId: A, requestedAt: at(1), confirmed: false },
          { userId: B, requestedAt: at(3), confirmed: false },
        ],
      },
    });
    await renderLocal(w);
    // One item, and it is A's (told apart by its request date): B, signed in, is not listed.
    expect(await screen.findByTestId('local-data-item-0')).toHaveTextContent(
      new RegExp(`Deletion requested ${formatLongDate(new Date(at(1)))}`),
    );
    expect(screen.queryByTestId('local-data-item-1')).toBeNull();
    expect(screen.queryByText(new RegExp(formatLongDate(new Date(at(3)))))).toBeNull();
    await expect(w.deletion.removeLocalData(B)).resolves.toEqual({ status: 'signed-in' });
    w.expectOthersKept();
  });

  it('a server confirmation found by checking again is reported as such', async () => {
    const { w } = pendingWorld(1);
    w.server.status.mockResolvedValue('deleted');
    await renderLocal(w);
    await fireEvent.press(await screen.findByTestId('local-data-check'));
    expect(await screen.findByText(LOCAL_DATA_MESSAGES.confirmed)).toBeTruthy();
    expect(w.filesOf(A)).toEqual([]);
    w.expectOthersKept();
  });

  it('a double tap on Remove removes once and reports it once', async () => {
    const { w } = pendingWorld(40);
    const spy = jest.spyOn(w.deletion, 'removeLocalData');
    await renderLocal(w);
    await fireEvent.press(await screen.findByTestId('local-data-remove-0'));
    const confirm = screen.getByTestId('local-data-dialog-confirm');
    // Both taps land before React renders again, as a fast double tap does.
    const tap = confirm.props.onClick as (event: unknown) => void;
    await act(async () => {
      tap({ nativeEvent: {}, persist: () => undefined });
      tap({ nativeEvent: {}, persist: () => undefined });
    });
    expect(await screen.findByText(LOCAL_DATA_MESSAGES.removed)).toBeTruthy();
    expect(screen.queryByText(LOCAL_DATA_MESSAGES.notPending)).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    w.expectOthersKept();
  });

  it('a failure to remove the files keeps the marker and receipt', async () => {
    const { w } = pendingWorld(40);
    const remove = w.files.remove;
    w.files.remove = async (name) => {
      if (name.startsWith('pending-workouts-')) throw new Error('file in use');
      return remove(name);
    };
    await renderLocal(w);
    await fireEvent.press(await screen.findByTestId('local-data-remove-0'));
    await fireEvent.press(screen.getByTestId('local-data-dialog-confirm'));
    expect(await screen.findByText(LOCAL_DATA_MESSAGES.failed)).toBeTruthy();
    expect(await w.markers.list()).toHaveLength(1);
    expect(w.vault.data.size).toBe(1);
  });

  it('with nothing waiting, there is nothing to remove', async () => {
    const w = world({ signedInAs: null });
    await renderLocal(w);
    expect(await screen.findByTestId('local-data-empty')).toBeTruthy();
    expect(screen.queryByTestId('local-data-check')).toBeNull();
  });
});

describe('welcome screen after a deletion', () => {
  it('shows the confirmed-deletion notice as success, and any other notice as an error', async () => {
    const w = world({ signedInAs: null });
    const view = await renderScreen(
      <WelcomeScreen notice={ACCOUNT_DELETED_NOTICE} deletion={w.deletion} />,
    );
    expect(screen.getByTestId('form-success')).toBeTruthy();
    await view.unmount();
    await renderScreen(<WelcomeScreen notice={INCOMPLETE} deletion={w.deletion} />);
    expect(screen.getByTestId('form-error')).toBeTruthy();
    expect(screen.queryByTestId('form-success')).toBeNull();
  });

  it('offers the local-data screen while a deletion is unconfirmed, and only then', async () => {
    const { w } = pendingWorld(1);
    const view = await renderScreen(<WelcomeScreen notice={INCOMPLETE} deletion={w.deletion} />);
    await fireEvent.press(await screen.findByTestId('pending-deletion-open'));
    expect(router.push).toHaveBeenCalledWith('/local-data');
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]); // opening it removes nothing
    await view.unmount();

    const clear = world({ signedInAs: null });
    await renderScreen(<WelcomeScreen deletion={clear.deletion} />);
    await act(async () => undefined);
    expect(screen.queryByTestId('pending-deletion-notice')).toBeNull();
  });
});

describe('the pending-deletion card', () => {
  it('shows each request with its status and when FITO checks, and updates after a check', async () => {
    const { w } = pendingWorld(1);
    await renderScreen(<WelcomeScreen notice={INCOMPLETE} deletion={w.deletion} />);
    const item = await screen.findByTestId('pending-deletion-item-0');
    expect(item).toHaveTextContent(new RegExp(STATUS_TEXT.unchecked));
    expect(screen.getByTestId('pending-deletion-notice')).toHaveTextContent(
      /when the app opens and when you return to it, at most once every five minutes/,
    );
    expect(screen.getByTestId('pending-deletion-notice')).not.toHaveTextContent(/keeps checking/);

    await act(async () => {
      await w.deletion.reconcile(); // the server says pending
    });
    await waitFor(() =>
      expect(screen.getByTestId('pending-deletion-item-0')).toHaveTextContent(
        new RegExp(STATUS_TEXT.pending),
      ),
    );
    expect(screen.getByTestId('pending-deletion-notice')).not.toHaveTextContent(DELETED_CLAIM);
    expect(screen.queryByTestId('deletion-confirmed-notice')).toBeNull();
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
  });

  it('a check that got no answer reads differently from one not made yet, and a later answer replaces it', async () => {
    const { w } = pendingWorld(1);
    await renderScreen(<PendingDeletionNotice deletion={w.deletion} />);
    const item = () => screen.getByTestId('pending-deletion-item-0');
    expect(await screen.findByTestId('pending-deletion-item-0')).toHaveTextContent(
      new RegExp(STATUS_TEXT.unchecked),
    );
    expect(item()).not.toHaveTextContent(/couldn't reach/);

    w.server.status.mockRejectedValue(offline());
    await act(async () => {
      await w.deletion.reconcile();
    });
    await waitFor(() => expect(item()).toHaveTextContent(new RegExp(STATUS_TEXT.unknown)));
    expect(item()).not.toHaveTextContent(/hasn't checked/);

    w.server.status.mockResolvedValue('pending');
    await act(async () => {
      await w.deletion.reconcile();
    });
    await waitFor(() => expect(item()).toHaveTextContent(new RegExp(STATUS_TEXT.pending)));
    expect(item()).not.toHaveTextContent(/couldn't reach/);
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
  });

  it('once the server confirms it, the card gives way to the confirmed state', async () => {
    const { w } = pendingWorld(1);
    await renderScreen(<WelcomeScreen deletion={w.deletion} />);
    expect(await screen.findByTestId('pending-deletion-notice')).toBeTruthy();
    w.server.status.mockResolvedValue('deleted');
    await act(async () => {
      await w.deletion.reconcile();
    });
    expect(await screen.findByTestId('deletion-confirmed-item-0')).toHaveTextContent(
      new RegExp(SETTLED_MESSAGE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
    expect(screen.queryByTestId('pending-deletion-notice')).toBeNull();
    expect(w.filesOf(A)).toEqual([]);
    w.expectOthersKept();
  });

  it('stays after signing in to another account, with its status, and offers no removal there', async () => {
    const { w } = pendingWorld(1, { signedInAs: B });
    await act(async () => {
      await w.deletion.reconcile();
    });
    await renderScreen(<PendingDeletionNotice deletion={w.deletion} />);
    expect(await screen.findByTestId('pending-deletion-item-0')).toHaveTextContent(
      new RegExp(STATUS_TEXT.pending),
    );
    expect(screen.getByText(SIGN_OUT_TO_REMOVE)).toBeTruthy();
    expect(screen.queryByTestId('pending-deletion-open')).toBeNull();
    // Only the signed-in account's own request can be kept, and only by that account.
    expect(screen.queryByTestId('pending-deletion-keep')).toBeNull();
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
    expect(await w.markers.list()).toHaveLength(1);
  });

  it("stays when signed in to the very account: signing in doesn't cancel it, and nothing is removed", async () => {
    const { w } = pendingWorld(1, { signedInAs: A });
    await act(async () => {
      await w.deletion.reconcile(); // never asks about, or touches, the account in use
    });
    expect(w.server.status).not.toHaveBeenCalled();
    await renderScreen(<PendingDeletionNotice deletion={w.deletion} />);
    const item = await screen.findByTestId('pending-deletion-item-0');
    expect(item).toHaveTextContent(new RegExp(STATUS_TEXT.signedIn));
    expect(item).toHaveTextContent(/signing in didn't cancel or finish it/);
    expect(item).not.toHaveTextContent(DELETED_CLAIM);
    expect(screen.queryByText(SIGN_OUT_TO_REMOVE)).toBeNull();
    expect(screen.queryByTestId('pending-deletion-open')).toBeNull();
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]);
    expect(await w.markers.list()).toHaveLength(1);
    expect(w.vault.data.has(A)).toBe(true);
  });

  it('keeps the account only through the confirmed, authenticated action; cancelling changes nothing', async () => {
    const { w } = pendingWorld(1, { signedInAs: A });
    await renderScreen(<PendingDeletionNotice deletion={w.deletion} />);
    await fireEvent.press(await screen.findByTestId('pending-deletion-keep'));
    expect(screen.getByTestId('pending-deletion-keep-dialog')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('pending-deletion-keep-dialog-cancel'));
    expect(screen.queryByTestId('pending-deletion-keep-dialog')).toBeNull();
    expect(await w.markers.list()).toHaveLength(1);

    await fireEvent.press(screen.getByTestId('pending-deletion-keep'));
    await fireEvent.press(screen.getByTestId('pending-deletion-keep-dialog-confirm'));
    expect(await screen.findByText(KEPT_MESSAGE)).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('pending-deletion-notice')).toBeNull());
    expect(await w.markers.list()).toEqual([]);
    expect(w.vault.data.has(A)).toBe(false);
    expect(w.filesOf(A)).toEqual([`pending-workouts-${A}`]); // the workouts stay
    expect(w.server.status).not.toHaveBeenCalled(); // the account in use is never asked about
    expect(w.session().status).toBe('signedIn');
    w.expectOthersKept();
  });

  it('keeps the request, and says so, when the server does not accept the session', async () => {
    const { w } = pendingWorld(1, { signedInAs: A });
    w.server.sessionValid = false;
    await renderScreen(<PendingDeletionNotice deletion={w.deletion} />);
    await fireEvent.press(await screen.findByTestId('pending-deletion-keep'));
    await fireEvent.press(screen.getByTestId('pending-deletion-keep-dialog-confirm'));
    expect(await screen.findByText(KEEP_MESSAGES.ended)).toBeTruthy();
    expect(screen.queryByText(KEPT_MESSAGE)).toBeNull();
    expect(await w.markers.list()).toHaveLength(1);
    expect(w.vault.data.has(A)).toBe(true);
    expect(w.server.status).not.toHaveBeenCalled();
  });

  it('the welcome screen no longer claims an export that does not exist', async () => {
    const w = world({ signedInAs: null });
    await renderScreen(<WelcomeScreen deletion={w.deletion} />);
    expect(screen.queryByText(/export/i)).toBeNull();
    expect(
      screen.getByText('Never sold, never used for ads. You can delete your account anytime.'),
    ).toBeTruthy();
  });
});

describe('Delete account and the status bar', () => {
  it('keeps the status-bar inset out of the scrolled form; the header is where it was', async () => {
    await renderDelete(world());
    const at = topSpacing(byTestId('header-back'));
    expect(at.outside).toBe(44); // on the screen container, which does not scroll
    expect(at.contentTop).toBe(16); // space[4], as before the inset moved
    expect(at.outside + at.contentTop).toBe(44 + 16);
    // The bottom inset is still in the scrolled content.
    expect(screen.getByTestId('delete-account-scroll').props.contentContainerStyle).toEqual(
      expect.arrayContaining([expect.objectContaining({ paddingBottom: 34 + 32 })]),
    );
  });
});

describe('the DELETE field and the Android keyboard', () => {
  const realOS = Platform.OS;
  afterEach(() => {
    Platform.OS = realOS;
    jest.restoreAllMocks();
  });

  /** Captures every keyboard listener (the screen's and the KeyboardAvoidingView's). */
  function fakeKeyboard() {
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      event: string,
      listener: (e: unknown) => void,
    ) => {
      (listeners[event] ??= []).push(listener);
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);
    const keyboardEvent = {
      endCoordinates: { screenX: 0, screenY: 1500, width: 1080, height: 900 },
      duration: 0,
      easing: 'keyboard',
    };
    return {
      show: () => act(async () => listeners.keyboardDidShow?.forEach((l) => l(keyboardEvent))),
      hide: () => act(async () => listeners.keyboardDidHide?.forEach((l) => l(keyboardEvent))),
      count: (event: string) => listeners[event]?.length ?? 0,
    };
  }
  /** Which field the (mocked) native input reports as focused. */
  const focus = (testID: string) =>
    jest
      .spyOn(TextInput.prototype as unknown as { isFocused: () => boolean }, 'isFocused')
      .mockImplementation(function (this: { props: { testID?: string } }) {
        return this.props.testID === testID;
      });
  const layout = () =>
    fireEvent(screen.getByTestId('delete-account-scroll'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1300 } },
    });

  it('scrolls the DELETE field into view when the keyboard opens for it, and again once the screen has shrunk', async () => {
    Platform.OS = 'android';
    const keyboard = fakeKeyboard();
    const scrollToEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
    await renderDelete(world());
    focus('delete-confirm');

    await keyboard.show();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    expect(scrollToEnd).toHaveBeenLastCalledWith({ animated: true });
    await layout(); // the padding above the keyboard has been applied
    expect(scrollToEnd).toHaveBeenCalledTimes(2);
    await layout(); // later layouts scroll nothing: normal scrolling is left alone
    expect(scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it('leaves the scroll position alone for the password field, and after the keyboard closes', async () => {
    Platform.OS = 'android';
    const keyboard = fakeKeyboard();
    const scrollToEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
    await renderDelete(world());

    focus('delete-password');
    await keyboard.show();
    await layout();
    expect(scrollToEnd).not.toHaveBeenCalled();

    focus('delete-confirm');
    await keyboard.show();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    await keyboard.hide(); // closed before the screen shrank: no late jump
    await layout();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('adds nothing on iOS', async () => {
    Platform.OS = 'ios';
    const keyboard = fakeKeyboard();
    const scrollToEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
    await renderDelete(world());
    focus('delete-confirm');
    expect(keyboard.count('keyboardDidShow')).toBe(0);
    await keyboard.show();
    await layout();
    expect(scrollToEnd).not.toHaveBeenCalled();
  });
});

describe('account IDs on screen', () => {
  const HEX_ID = /[0-9a-f]{24}/i;

  /** Every test ID, accessibility label and hint in the rendered tree. */
  function exposedStrings(): string[] {
    const found: string[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      const { props, children } = node as {
        props?: Record<string, unknown>;
        children?: unknown[];
      };
      for (const key of [
        'testID',
        'nativeID',
        'accessibilityLabel',
        'accessibilityHint',
        'aria-label',
      ]) {
        const value = props?.[key];
        if (typeof value === 'string') found.push(value);
      }
      children?.forEach(walk);
    };
    walk(screen.toJSON());
    return found;
  }

  it('never appear in test IDs or accessibility labels, on the card or the local-data screen', async () => {
    const ra = testReceipt();
    const rb = testReceipt();
    const w = world({
      signedInAs: null,
      receipts: { [A]: ra, [B]: rb },
      files: {
        [DELETION_MARKERS_FILE]: [
          { userId: A, requestedAt: at(1), confirmed: false },
          { userId: B, requestedAt: at(2), confirmed: false },
        ],
      },
    });
    w.server.status.mockImplementation(async (receipt) => (receipt === ra ? 'deleted' : 'pending'));
    await act(async () => {
      await w.deletion.reconcile(); // A confirmed and settled, B still pending
    });

    await renderScreen(<PendingDeletionNotice deletion={w.deletion} />);
    expect(await screen.findByTestId('deletion-confirmed-item-0')).toBeTruthy();
    expect(screen.getByTestId('pending-deletion-item-0')).toBeTruthy();
    const onCard = exposedStrings();
    expect(onCard.length).toBeGreaterThan(0);
    expect(onCard.filter((s) => HEX_ID.test(s))).toEqual([]);
    await screen.unmount();

    await renderLocal(w);
    expect(await screen.findByTestId('local-data-remove-0')).toBeTruthy();
    const onLocalData = exposedStrings();
    expect(onLocalData).toEqual(
      expect.arrayContaining(['local-data-item-0', 'local-data-remove-0']),
    );
    expect(onLocalData.filter((s) => HEX_ID.test(s))).toEqual([]);
  });
});
