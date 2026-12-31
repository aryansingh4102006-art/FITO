/**
 * Account deletion from the app, through the real session manager, the real workout store and
 * deletion markers (on in-memory files) and the real photo-cache clean-up (on a fake file system).
 * The server is faked with the state it keeps: each account is active, locked or deleted, and its
 * sessions are revoked once deletion starts, as POST /api/v1/me/delete does.
 */
import {
  deletionStatusResponseSchema,
  type AuthSessionResponse,
  type LastPerformance,
  type LogWorkoutRequest,
} from '@fito/shared';
import {
  ACCOUNT_DELETED_NOTICE,
  DELETE_TIMEOUT_MS,
  DELETION_MESSAGES,
  DELETION_STATUS_TIMEOUT_MS,
  checkDeletionStatus,
  FOREGROUND_RECONCILE_INTERVAL_MS,
  KEEP_MESSAGES,
  createAccountDeletion,
  type DeleteAccountInput,
} from '@/lib/account/delete-account';
import { DELETION_MARKERS_FILE, createDeletionMarkers } from '@/lib/account/deletion-markers';
import { createMemoryReceiptVault, newDeletionReceipt } from '@/lib/account/deletion-receipts';
import { ApiClientError, type ApiRequest } from '@/lib/api/client';
import { SESSION_ENDED, createSessionManager, type SessionDeps } from '@/lib/auth/session';
import {
  PHOTO_CACHE_FOLDERS,
  clearPhotoCaches,
  type CacheFileSystem,
} from '@/lib/device/photo-cache';
import { createActiveWorkoutStore, unsyncedWorkouts } from '@/lib/training/active-workout';
import { createMemoryStorage } from '@/lib/training/storage';
import { toggleSetDone, updateSet } from '@/lib/training/workout';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-crypto', () => ({ getRandomBytes: jest.fn() }));

/** Distinct receipts, made as the app makes them but from a counter instead of the OS generator. */
let receiptsMade = 0;
const testReceipt = () => {
  receiptsMade += 1;
  return newDeletionReceipt((n) => new Uint8Array(n).fill(receiptsMade));
};
const STATUS_PATH = '/api/v1/account-deletions/status';

const NOW = Date.parse('2026-12-23T09:00:00.000Z');
const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const PASSWORD = 'correct horse battery';
const DELETE: DeleteAccountInput = {
  password: PASSWORD,
  confirm: 'DELETE',
  acknowledgedUnsynced: 0,
};

const PHOTO_FOLDERS = PHOTO_CACHE_FOLDERS.map((name) => `cache/${name}`);
const KEPT_FOLDERS = ['document/fito', 'cache/http-cache', 'document/Camera'];
/** Another account's files and an unrelated file: no deletion may touch them. */
const OTHER_FILES = {
  [`active-workout-${B}`]: { clientId: 'b-active' },
  [`pending-workouts-${B}`]: [{ request: { clientId: 'b-queued' }, error: null }],
  'unrelated-setting': { keep: true },
};

function fakeDevice() {
  const present = new Set([...PHOTO_FOLDERS, ...KEPT_FOLDERS]);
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
      present.delete(this.path);
    }
  }
  const fs = { Paths, Directory } as unknown as CacheFileSystem;
  return {
    fs: () => fs,
    photosLeft: () => PHOTO_FOLDERS.filter((p) => present.has(p)),
    keptLeft: () => KEPT_FOLDERS.filter((p) => present.has(p)),
  };
}

let issued = 0;
function sessionFor(userId: string): AuthSessionResponse {
  issued += 1;
  return {
    user: {
      id: userId,
      email: `${userId.slice(0, 1)}@example.com`,
      emailVerified: true,
      onboardingCompleted: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    tokens: {
      tokenType: 'Bearer',
      accessToken: `access-${issued}`,
      accessTokenExpiresAt: new Date(NOW + 15 * 60_000).toISOString(),
      refreshToken: `refresh-${issued}`.padEnd(43, 'x'),
      refreshTokenExpiresAt: new Date(NOW + 30 * 86_400_000).toISOString(),
    },
  };
}

const apiError = (code: string, message: string, status: number, retryAfter?: number) =>
  new ApiClientError(code as ApiClientError['code'], message, status, undefined, retryAfter);
const offline = () => new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.');
const unauthenticated = () => apiError('UNAUTHENTICATED', 'Your session has ended.', 401);
const WRONG_PASSWORD = 'That password is incorrect.';
const INCOMPLETE =
  "We couldn't finish deleting your account. It is locked and can no longer be used. Sign in again later to finish deleting it.";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

/** What the fake server knows about each account. Missing means active. */
interface FakeServer {
  account: Record<string, 'active' | 'locked' | 'deleted'>;
  /** Sessions revoked (deletion started). */
  revoked: Record<string, boolean>;
  /** Fails every request after the deletion one, as when the connection drops. */
  offlineAfterDelete: boolean;
  /** Recorded deletion receipts and the account each answers for (the real server keeps a hash). */
  receipts: Record<string, string>;
  /** Receipts past their 30 days. */
  expired: Set<string>;
  /** The status check fails: offline, or a thrown error such as a rate limit. */
  statusFails?: () => ApiClientError;
  /** A sign-in to a locked account finishes its deletion, as the real server does. */
  finishOnSignIn?: boolean;
  /** GET /me fails, as when the connection drops. */
  meFails?: () => ApiClientError;
  /** Resuming a session fails, as when the server cannot be reached at launch. */
  refreshFails?: () => ApiClientError;
  /** Resuming a session waits for this, as a slow answer does. */
  refreshGate?: Promise<void>;
}

type DeleteHandler = (server: FakeServer, userId: string, receipt?: string) => Promise<unknown>;

/** Recorded after the password check, before the lock. */
const record = (server: FakeServer, userId: string, receipt?: string) => {
  if (receipt) server.receipts[receipt] = userId;
};
/** The server's default: deletes the account, revokes its sessions and confirms. */
const deletes: DeleteHandler = async (server, userId, receipt) => {
  record(server, userId, receipt);
  server.account[userId] = 'deleted';
  server.revoked[userId] = true;
  return { deleted: true };
};
/** Locks and revokes, then cannot finish: 503. */
const locksThenFails: DeleteHandler = async (server, userId, receipt) => {
  record(server, userId, receipt);
  server.account[userId] = 'locked';
  server.revoked[userId] = true;
  throw apiError('SERVICE_UNAVAILABLE', INCOMPLETE, 503);
};

/** POST /account-deletions/status as the server answers it. */
function statusFor(server: FakeServer, receipt: string) {
  const userId = server.receipts[receipt];
  if (!userId || server.expired.has(receipt)) return 'not_found';
  const state = server.account[userId] ?? 'active';
  return state === 'deleted' ? 'deleted' : state === 'locked' ? 'pending' : 'not_found';
}

/**
 * A phone holding B's files and an unrelated file, signed in as A (or `userId`) unless
 * `signedIn` is false. Pass `files` and `device` from another phone to restart the app on it.
 */
async function phone(
  options: {
    onDelete?: DeleteHandler;
    logWorkout?: (req: LogWorkoutRequest) => Promise<never>;
    userId?: string;
    signedIn?: boolean;
    files?: ReturnType<typeof createMemoryStorage>;
    device?: ReturnType<typeof fakeDevice>;
    server?: FakeServer;
    vault?: ReturnType<typeof createMemoryReceiptVault>;
    newReceipt?: () => string;
    /** The deletion module's clock (for the foreground throttle). */
    clock?: { now: number };
    /** Signed out: resume the stored session at launch, as the app does (default true). */
    bootstrap?: boolean;
  } = {},
) {
  const clock = options.clock ?? { now: NOW };
  const vault = options.vault ?? createMemoryReceiptVault();
  const device = options.device ?? fakeDevice();
  const files = options.files ?? createMemoryStorage(OTHER_FILES);
  const server: FakeServer = options.server ?? {
    account: {},
    revoked: {},
    offlineAfterDelete: false,
    receipts: {},
    expired: new Set(),
  };
  let stored: string | null = null;
  let current = options.userId ?? A;
  let deleteSent = false;
  const requests: ApiRequest<unknown>[] = [];
  const usable = (id: string) =>
    (server.account[id] ?? 'active') === 'active' && !server.revoked[id];

  const request = jest.fn(async (req: ApiRequest<unknown>) => {
    requests.push(req);
    if (deleteSent && server.offlineAfterDelete) throw offline();
    switch (req.path) {
      case '/api/v1/auth/login':
        if (server.account[current] === 'locked' && server.finishOnSignIn)
          server.account[current] = 'deleted';
        if ((server.account[current] ?? 'active') !== 'active') throw unauthenticated();
        server.revoked[current] = false;
        return sessionFor(current);
      case '/api/v1/auth/refresh':
        await server.refreshGate;
        if (server.refreshFails) throw server.refreshFails();
        if (!usable(current)) throw unauthenticated();
        return sessionFor(current);
      case '/api/v1/auth/logout':
        return undefined;
      case '/api/v1/me':
        if (server.meFails) throw server.meFails();
        if (!usable(current)) throw unauthenticated();
        return undefined;
      case '/api/v1/me/delete': {
        deleteSent = true;
        const { receipt } = req.body as { receipt?: string };
        const reply = await (options.onDelete ?? deletes)(server, current, receipt);
        // As the real client does: a reply that fails the contract is an error, not a result.
        if (req.schema && !req.schema.safeParse(reply).success)
          throw new ApiClientError('INVALID_RESPONSE', 'Did not match.', 200);
        return reply;
      }
      case STATUS_PATH: {
        // Public: never sent with a token.
        if (req.accessToken) throw new Error('the status check must not carry a token');
        if (server.statusFails) throw server.statusFails();
        return { status: statusFor(server, (req.body as { receipt: string }).receipt) };
      }
      default:
        throw new Error(`unexpected ${req.path}`);
    }
  }) as SessionDeps['request'];
  const manager = createSessionManager({
    request,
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
    onSignedOut: () => clearPhotoCaches(device.fs),
  });
  const logWorkout = jest.fn(options.logWorkout ?? (async () => Promise.reject(offline())));
  const workouts = createActiveWorkoutStore({
    storage: files,
    api: {
      logWorkout,
      lastPerformance: async (): Promise<LastPerformance> => ({ items: [] }),
    },
    getSession: manager.getState,
    subscribeSession: manager.subscribe,
    now: () => NOW,
  });
  const markers = createDeletionMarkers(files, () => NOW);
  const onCheckFailed = jest.fn();
  const deletion = createAccountDeletion({
    authorized: (req) => manager.authorized(req),
    getSession: manager.getState,
    endSession: manager.endSession,
    workouts,
    markers,
    receipts: vault,
    newReceipt: options.newReceipt ?? testReceipt,
    checkDeletion: async (receipt) =>
      (
        await request({
          method: 'POST',
          path: STATUS_PATH,
          body: { receipt },
          schema: deletionStatusResponseSchema,
        })
      ).status,
    subscribeSession: manager.subscribe,
    onCheckFailed,
    now: () => clock.now,
  });

  if (options.signedIn ?? true) {
    await manager.signIn({ email: 'a@example.com', password: PASSWORD });
    await settle(); // the workout store reads this account's files
  } else if (options.bootstrap ?? true) {
    await manager.bootstrap();
  }

  const deleteRequests = () => requests.filter((r) => r.path === '/api/v1/me/delete');
  const statusRequests = () => requests.filter((r) => r.path === STATUS_PATH);
  const filesOf = (id: string) =>
    [`active-workout-${id}`, `pending-workouts-${id}`].filter((name) => files.data.has(name));
  const signInAs = async (id: string) => {
    current = id;
    await manager.signIn({ email: `${id.slice(0, 1)}@example.com`, password: PASSWORD });
    await settle();
  };
  /** Closes the app and opens it again on the same phone, signed out. */
  const restart = () => phone({ ...options, files, device, server, vault, signedIn: false });
  /** Puts a stored refresh token on this phone, as a session kept from an earlier run. */
  const storeToken = (token: string) => {
    stored = token;
  };
  /** The account the fake server signs in or refreshes. */
  const actAs = (id: string) => {
    current = id;
  };
  return {
    manager,
    workouts,
    deletion,
    markers,
    device,
    files,
    server,
    logWorkout,
    stored: () => stored,
    vault,
    clock,
    deleteRequests,
    statusRequests,
    filesOf,
    signInAs,
    restart,
    storeToken,
    actAs,
    onCheckFailed,
    request,
  };
}

type Phone = Awaited<ReturnType<typeof phone>>;

/** Starts a workout with one ticked set: an unfinished workout saved on the phone. */
function startWorkout(p: Phone) {
  const w = p.workouts.start(
    {
      name: 'Bench day',
      exercises: [
        { exerciseId: 'barbell-bench-press', sets: 2, repMin: 5, repMax: 5, restSec: 90 },
      ],
    },
    'kg',
  );
  const e = w.exercises[0];
  const s = e?.sets[0];
  if (!e || !s) throw new Error('no set');
  p.workouts.update(
    (x) => toggleSetDone(updateSet(x, e.key, s.key, { weight: '60' }), e.key, s.key, 0).workout,
  );
}

/** An unfinished workout, then finished offline: one workout queued for upload. */
async function queueWorkout(p: Phone) {
  startWorkout(p);
  const result = await p.workouts.finish();
  expect(result.status).toBe('queued');
  await settle();
}

const QUEUED_A = [`pending-workouts-${A}`];

/** Nothing on the phone changed: still signed in, token, workout files and photo caches kept. */
function expectUntouched(p: Phone, ownFiles: string[] = []) {
  expect(p.manager.getState().status).toBe('signedIn');
  expect(p.stored()).not.toBeNull();
  expect(p.filesOf(A)).toEqual(ownFiles);
  expect(p.device.photosLeft()).toEqual(PHOTO_FOLDERS);
  expectOthersKept(p);
}

function expectOthersKept(p: Phone) {
  for (const [name, value] of Object.entries(OTHER_FILES)) {
    expect(p.files.data.get(name)).toBe(JSON.stringify(value));
  }
  expect(p.device.keptLeft()).toEqual(KEPT_FOLDERS);
}

const markerOf = async (p: Phone, id = A) => (await p.markers.list()).find((m) => m.userId === id);

beforeEach(() => {
  jest.useRealTimers(); // the setup file installs fake timers; these tests wait on real promises
  issued = 0;
  receiptsMade = 0;
});

describe('confirmed deletion', () => {
  it('sends the password and DELETE, then clears everything of this account on the phone', async () => {
    const p = await phone();
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toEqual({
      status: 'deleted',
      localCleanup: 'complete',
    });

    const [request] = p.deleteRequests();
    expect(request).toMatchObject({
      method: 'POST',
      path: '/api/v1/me/delete',
      body: {
        password: PASSWORD,
        confirm: 'DELETE',
        receipt: expect.stringMatching(/^[\w-]{43}$/),
      },
      timeoutMs: DELETE_TIMEOUT_MS,
    });
    expect(request?.accessToken).toBeTruthy();
    expect(p.manager.getState()).toEqual({ status: 'signedOut', notice: ACCOUNT_DELETED_NOTICE });
    expect(p.stored()).toBeNull();
    expect(p.device.photosLeft()).toEqual([]);
    expect(p.filesOf(A)).toEqual([]);
    expect(p.workouts.getState().status).toBe('signedOut');
    expect(p.files.data.has(DELETION_MARKERS_FILE)).toBe(false);
    expectOthersKept(p);
  });

  it('deletes unsynced workouts only after the user acknowledged every one of them', async () => {
    const p = await phone();
    await queueWorkout(p);
    startWorkout(p);
    await settle();
    expect(p.filesOf(A)).toEqual([`active-workout-${A}`, `pending-workouts-${A}`]);

    const warned = await p.deletion.deleteAccount(DELETE);
    expect(warned).toEqual({
      status: 'unsynced',
      unsynced: { status: 'known', inProgress: true, queued: 1, total: 2 },
    });
    await expect(
      p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 }),
    ).resolves.toMatchObject({ status: 'unsynced' });
    expect(p.deleteRequests()).toHaveLength(0);
    expect(await p.markers.list()).toEqual([]);
    expectUntouched(p, [`active-workout-${A}`, `pending-workouts-${A}`]);
    expect(p.workouts.getState().pending).toHaveLength(1);
    expect(p.workouts.getState().active).not.toBeNull();

    await expect(p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 2 })).resolves.toEqual(
      { status: 'deleted', localCleanup: 'complete' },
    );
    expect(p.filesOf(A)).toEqual([]);
    expectOthersKept(p);
  });

  it('warns again when a workout is queued after the warning', async () => {
    const p = await phone();
    startWorkout(p);
    await settle();
    const first = await p.deletion.deleteAccount(DELETE);
    expect(first).toMatchObject({ unsynced: { total: 1 } });

    await p.workouts.finish(); // queued offline
    await queueWorkout(p); // and one more
    await expect(
      p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 }),
    ).resolves.toMatchObject({
      status: 'unsynced',
      unsynced: { inProgress: false, queued: 2, total: 2 },
    });
    expect(p.deleteRequests()).toHaveLength(0);
  });

  it("refuses while this account's workout files are still being read", async () => {
    const p = await phone();
    await p.manager.signOut();
    await p.manager.signIn({ email: 'a@example.com', password: PASSWORD });
    // No settle: the workout store has not finished reading the files.
    expect(unsyncedWorkouts(p.workouts.getState())).toEqual({ status: 'checking' });
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toEqual({ status: 'checking' });
    expect(p.deleteRequests()).toHaveLength(0);
  });

  it('sends one request when the button is pressed twice', async () => {
    const answer = deferred<unknown>();
    const p = await phone({ onDelete: () => answer.promise });
    const first = p.deletion.deleteAccount(DELETE);
    const second = p.deletion.deleteAccount(DELETE);
    await settle();
    answer.resolve({ deleted: true });
    await expect(Promise.all([first, second])).resolves.toEqual([
      { status: 'deleted', localCleanup: 'complete' },
      { status: 'deleted', localCleanup: 'complete' },
    ]);
    expect(p.deleteRequests()).toHaveLength(1);
  });
});

describe('the deletion marker', () => {
  it('is saved before the request is sent, and holds no password, token or email', async () => {
    let atSend: string | undefined;
    let files: Phone['files'] | undefined;
    const p = await phone({
      onDelete: async (server, userId) => {
        atSend = files?.data.get(DELETION_MARKERS_FILE);
        return deletes(server, userId);
      },
    });
    files = p.files;
    await p.deletion.deleteAccount(DELETE);

    expect(JSON.parse(atSend ?? 'null')).toEqual([
      { userId: A, requestedAt: new Date(NOW).toISOString(), confirmed: false },
    ]);
    for (const secret of [PASSWORD, 'access-', 'refresh-', '@example.com']) {
      expect(atSend).not.toContain(secret);
    }
  });

  it('if it cannot be saved, nothing is sent', async () => {
    const p = await phone();
    const write = p.files.write;
    p.files.write = async (name, value) => {
      if (name === DELETION_MARKERS_FILE) throw new Error('disk full');
      return write(name, value);
    };
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toEqual({
      status: 'not-sent',
      message: DELETION_MESSAGES.notSent,
    });
    expect(p.deleteRequests()).toHaveLength(0);
    expectUntouched(p);
  });

  it('goes when the server answers that nothing was deleted (wrong password, rate limit)', async () => {
    let attempts = 0;
    const p = await phone({
      onDelete: async (server, userId) => {
        attempts += 1;
        if (attempts === 1) throw apiError('FORBIDDEN', WRONG_PASSWORD, 403);
        if (attempts === 2) throw apiError('RATE_LIMITED', 'Too many attempts.', 429, 600);
        return deletes(server, userId);
      },
    });
    await queueWorkout(p);
    const input = { ...DELETE, password: 'wrong password!', acknowledgedUnsynced: 1 };
    await expect(p.deletion.deleteAccount(input)).resolves.toEqual({
      status: 'refused',
      message: WRONG_PASSWORD,
    });
    expect(await p.markers.list()).toEqual([]);
    expectUntouched(p, QUEUED_A);

    await expect(p.deletion.deleteAccount(input)).resolves.toEqual({
      status: 'rate-limited',
      message: 'Too many attempts.',
      retryAfterSeconds: 600,
    });
    expect(await p.markers.list()).toEqual([]);

    await expect(p.deletion.deleteAccount({ ...input, password: PASSWORD })).resolves.toEqual({
      status: 'deleted',
      localCleanup: 'complete',
    });
    expect(p.filesOf(A)).toEqual([]);
  });

  it('stays after a wrong password if an earlier attempt went unanswered', async () => {
    let attempts = 0;
    const p = await phone({
      onDelete: async () => {
        attempts += 1;
        if (attempts === 1) throw new ApiClientError('TIMEOUT', 'Too slow.');
        throw apiError('FORBIDDEN', WRONG_PASSWORD, 403);
      },
    });
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toMatchObject({ status: 'unknown' });
    await expect(
      p.deletion.deleteAccount({ ...DELETE, password: 'wrong password!' }),
    ).resolves.toMatchObject({ status: 'refused' });
    // The first attempt may still delete the account on the server.
    expect(await markerOf(p)).toMatchObject({ confirmed: false });
  });
});

describe('without confirmation, workout files are kept and the session is checked', () => {
  it('503: the server revoked the session, so the phone signs out, keeping files and marker', async () => {
    const p = await phone({ onDelete: locksThenFails });
    await queueWorkout(p);
    await expect(p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 })).resolves.toEqual(
      { status: 'incomplete', message: INCOMPLETE, session: 'ended' },
    );

    // Not signed in on a session the server ended, and told why.
    expect(p.manager.getState()).toEqual({ status: 'signedOut', notice: INCOMPLETE });
    expect(p.stored()).toBeNull();
    // Not confirmed: the workout files and the marker stay.
    expect(p.filesOf(A)).toEqual(QUEUED_A);
    expect(await markerOf(p)).toMatchObject({ confirmed: false });
    expectOthersKept(p);
  });

  it('503 before the account was locked: the session is still valid, so it stays', async () => {
    const p = await phone({
      onDelete: async () => {
        throw apiError('SERVICE_UNAVAILABLE', 'The database is unavailable.', 503);
      },
    });
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toEqual({
      status: 'incomplete',
      message: 'The database is unavailable.',
      session: 'active',
    });
    expectUntouched(p);
  });

  it.each([
    ['offline', offline()],
    ['timed out', new ApiClientError('TIMEOUT', 'The server took too long to respond.')],
    ['a server error', apiError('INTERNAL_ERROR', 'Something went wrong.', 500)],
    ['an unexpected reply', new ApiClientError('INVALID_RESPONSE', 'Unexpected.', 502)],
  ])(
    '%s before anything was deleted: still signed in, nothing cleared, retrying works',
    async (_, error) => {
      let attempts = 0;
      const p = await phone({
        onDelete: async (server, userId) => {
          attempts += 1;
          if (attempts === 1) throw error;
          return deletes(server, userId);
        },
      });
      await queueWorkout(p);
      const input = { ...DELETE, acknowledgedUnsynced: 1 };
      await expect(p.deletion.deleteAccount(input)).resolves.toEqual({
        status: 'unknown',
        message: DELETION_MESSAGES.unknown,
        session: 'active',
      });
      expectUntouched(p, QUEUED_A);
      expect(await markerOf(p)).toMatchObject({ confirmed: false });

      await expect(p.deletion.deleteAccount(input)).resolves.toEqual({
        status: 'deleted',
        localCleanup: 'complete',
      });
      expect(p.deleteRequests()).toHaveLength(2);
      expect(p.filesOf(A)).toEqual([]);
      expect(await p.markers.list()).toEqual([]);
    },
  );

  it('a 200 reply without the confirmation is not success', async () => {
    const p = await phone({ onDelete: async () => ({ deleted: false }) });
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toMatchObject({
      status: 'unknown',
      session: 'active',
    });
    expectUntouched(p);
  });

  it('the account was deleted, the reply was lost and the status cannot be checked: signed out, files kept, never "deleted"', async () => {
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        await deletes(server, userId, receipt);
        server.statusFails = offline;
        throw offline(); // the confirmation never reaches the phone
      },
    });
    await queueWorkout(p);
    await expect(p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 })).resolves.toEqual(
      { status: 'signed-out', message: DELETION_MESSAGES.sessionEnded },
    );
    expect(p.manager.getState()).toEqual({
      status: 'signedOut',
      notice: DELETION_MESSAGES.sessionEnded,
    });
    expect(p.filesOf(A)).toEqual(QUEUED_A);
    expect(await markerOf(p)).toMatchObject({ confirmed: false });
  });

  it('no answer and no way to check: nothing changes at all', async () => {
    const p = await phone({
      onDelete: async (server, userId) => {
        server.offlineAfterDelete = true;
        return locksThenFails(server, userId).catch(() => Promise.reject(offline()));
      },
    });
    await queueWorkout(p);
    await expect(p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 })).resolves.toEqual(
      { status: 'unknown', message: DELETION_MESSAGES.unknown, session: 'unknown' },
    );
    expectUntouched(p, QUEUED_A);
    expect(await markerOf(p)).toMatchObject({ confirmed: false });
  });

  it.each([
    ['a lower-case confirmation', { confirm: 'delete' }],
    ['no confirmation', { confirm: '' }],
    ['no password', { password: '' }],
  ])('%s is refused before anything is sent or saved', async (_, change) => {
    const p = await phone();
    await expect(p.deletion.deleteAccount({ ...DELETE, ...change })).resolves.toMatchObject({
      status: 'invalid',
    });
    expect(p.deleteRequests()).toHaveLength(0);
    expect(await p.markers.list()).toEqual([]);
    expectUntouched(p);
  });

  it('nothing is sent without a session', async () => {
    const p = await phone();
    await p.manager.signOut();
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toMatchObject({ status: 'signed-out' });
    expect(p.deleteRequests()).toHaveLength(0);
  });
});

describe('recovery after the app restarts', () => {
  it('a confirmed deletion whose file clean-up failed is finished at the next launch', async () => {
    const p = await phone();
    await queueWorkout(p);
    const remove = p.files.remove;
    p.files.remove = async (name) => {
      if (name.startsWith('pending-workouts-')) throw new Error('file in use');
      return remove(name);
    };
    await expect(p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 })).resolves.toEqual(
      { status: 'deleted', localCleanup: 'incomplete' },
    );
    expect(p.manager.getState()).toEqual({ status: 'signedOut', notice: ACCOUNT_DELETED_NOTICE });
    expect(p.filesOf(A)).toEqual(QUEUED_A);
    expect(await markerOf(p)).toMatchObject({ confirmed: true });

    p.files.remove = remove;
    const relaunched = await p.restart();
    await expect(relaunched.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [] });
    expect(relaunched.filesOf(A)).toEqual([]);
    expect(relaunched.files.data.has(DELETION_MARKERS_FILE)).toBe(false);
    expectOthersKept(relaunched);

    // Repeating it is harmless.
    await expect(relaunched.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [] });
    expectOthersKept(relaunched);
  });

  it('an unconfirmed deletion keeps its files and marker across restarts', async () => {
    const p = await phone({ onDelete: locksThenFails });
    await queueWorkout(p);
    await p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });
    expect(p.manager.getState().status).toBe('signedOut'); // the server revoked it

    for (let launch = 0; launch < 2; launch += 1) {
      const relaunched = await p.restart();
      await expect(relaunched.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
      expect(relaunched.filesOf(A)).toEqual(QUEUED_A);
      expect(await markerOf(relaunched)).toMatchObject({ confirmed: false });
    }
  });

  it('a locked account cannot sign in, and its files stay', async () => {
    const p = await phone({ onDelete: locksThenFails });
    await queueWorkout(p);
    await p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });
    const relaunched = await p.restart();
    await expect(
      relaunched.manager.signIn({ email: 'a@example.com', password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await relaunched.deletion.reconcile();
    expect(relaunched.filesOf(A)).toEqual(QUEUED_A);
  });

  it("reconciling touches only confirmed markers, never another account's files", async () => {
    const files = createMemoryStorage({
      ...OTHER_FILES,
      [`pending-workouts-${A}`]: [{ request: { clientId: 'a-queued' }, error: null }],
      [DELETION_MARKERS_FILE]: [
        { userId: A, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: true },
        { userId: B, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: false },
        { userId: '../../secrets', requestedAt: 'x', confirmed: true }, // ignored
        'garbage', // ignored
      ],
    });
    const p = await phone({ files, signedIn: false });
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [B] });
    expect(p.filesOf(A)).toEqual([]);
    expect(p.filesOf(B)).toEqual([`active-workout-${B}`, `pending-workouts-${B}`]);
    expect(p.files.data.get('unrelated-setting')).toBe(JSON.stringify({ keep: true }));
    expect(await p.markers.list()).toEqual([
      { userId: B, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: false },
    ]);
  });

  it('never cleans up the account that is signed in', async () => {
    const files = createMemoryStorage({
      [`pending-workouts-${A}`]: [{ request: { clientId: 'a-queued' }, error: null }],
      [DELETION_MARKERS_FILE]: [
        { userId: A, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: true },
      ],
    });
    const p = await phone({ files });
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
    expect(p.filesOf(A)).toEqual(QUEUED_A);
  });
});

describe('deletion receipts', () => {
  const sentReceipt = (p: Phone, i = 0) =>
    (p.deleteRequests()[i]?.body as { receipt?: string } | undefined)?.receipt;

  it('is made, kept in the secure vault before sending, and never written to the files', async () => {
    let atSend: string | null = null;
    let vault: Phone['vault'] | undefined;
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        atSend = (await vault?.load(A)) ?? null;
        return locksThenFails(server, userId, receipt);
      },
    });
    vault = p.vault;
    await p.deletion.deleteAccount(DELETE);

    const receipt = sentReceipt(p);
    expect(receipt).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(atSend).toBe(receipt);
    for (const value of p.files.data.values()) expect(value).not.toContain(receipt);
    // Not finished: the receipt stays for the next check.
    expect(await p.vault.load(A)).toBe(receipt);
  });

  it('goes with the marker once the deletion is confirmed and cleaned up', async () => {
    const p = await phone();
    await p.deletion.deleteAccount(DELETE);
    expect(sentReceipt(p)).toBeTruthy();
    expect(p.vault.data.size).toBe(0);
  });

  it('nothing is sent if no receipt can be made or saved', async () => {
    const noRandom = await phone({
      newReceipt: () => {
        throw new Error('no secure random generator');
      },
    });
    await expect(noRandom.deletion.deleteAccount(DELETE)).resolves.toMatchObject({
      status: 'not-sent',
    });
    expect(noRandom.deleteRequests()).toHaveLength(0);
    expect(await noRandom.markers.list()).toEqual([]);
    expectUntouched(noRandom);

    const noVault = await phone();
    noVault.vault.save = async () => {
      throw new Error('keystore unavailable');
    };
    await expect(noVault.deletion.deleteAccount(DELETE)).resolves.toMatchObject({
      status: 'not-sent',
    });
    expect(noVault.deleteRequests()).toHaveLength(0);
    expectUntouched(noVault);
  });

  it('a retry sends the same receipt', async () => {
    let attempts = 0;
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        attempts += 1;
        if (attempts === 1) throw new ApiClientError('TIMEOUT', 'Too slow.');
        return deletes(server, userId, receipt);
      },
    });
    await p.deletion.deleteAccount(DELETE);
    await p.deletion.deleteAccount(DELETE);
    expect(sentReceipt(p, 0)).toBeTruthy();
    expect(sentReceipt(p, 1)).toBe(sentReceipt(p, 0));
    expect(receiptsMade).toBe(1);
  });

  it('goes with the marker after a wrong password, and stays if an earlier attempt went unanswered', async () => {
    const wrong = await phone({
      onDelete: async () => Promise.reject(apiError('FORBIDDEN', WRONG_PASSWORD, 403)),
    });
    await wrong.deletion.deleteAccount(DELETE);
    expect(wrong.vault.data.size).toBe(0);

    let attempts = 0;
    const p = await phone({
      onDelete: async () => {
        attempts += 1;
        if (attempts === 1) throw new ApiClientError('TIMEOUT', 'Too slow.');
        throw apiError('FORBIDDEN', WRONG_PASSWORD, 403);
      },
    });
    await p.deletion.deleteAccount(DELETE);
    await p.deletion.deleteAccount({ ...DELETE, password: 'wrong password!' });
    expect(await p.vault.load(A)).toBe(sentReceipt(p, 0));
  });

  it('the reply was lost after the account was deleted: the receipt confirms it at once', async () => {
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        await deletes(server, userId, receipt);
        throw offline();
      },
    });
    await queueWorkout(p);
    await expect(p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 })).resolves.toEqual(
      { status: 'deleted', localCleanup: 'complete' },
    );
    expect(p.manager.getState()).toEqual({ status: 'signedOut', notice: ACCOUNT_DELETED_NOTICE });
    expect(p.filesOf(A)).toEqual([]);
    expect(await p.markers.list()).toEqual([]);
    expect(p.vault.data.size).toBe(0);
    expectOthersKept(p);
  });

  it('the session was refused during the request, but an earlier attempt had deleted it: confirmed', async () => {
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        await deletes(server, userId, receipt);
        throw unauthenticated();
      },
    });
    await expect(p.deletion.deleteAccount(DELETE)).resolves.toEqual({
      status: 'deleted',
      localCleanup: 'complete',
    });
  });

  it('pending after a 503; deleted once a later sign-in finishes it; cleaned at the next launch', async () => {
    const p = await phone({ onDelete: locksThenFails });
    await queueWorkout(p);
    await p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });

    const first = await p.restart();
    await expect(first.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
    expect(first.statusRequests()).toHaveLength(1);
    expect(first.filesOf(A)).toEqual(QUEUED_A);

    // The user signs in again: the server finishes the deletion and says the account is gone.
    first.server.finishOnSignIn = true;
    await expect(
      first.manager.signIn({ email: 'a@example.com', password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    const second = await first.restart();
    await expect(second.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [] });
    expect(second.filesOf(A)).toEqual([]);
    expect(await second.markers.list()).toEqual([]);
    expect(second.vault.data.size).toBe(0);
    expectOthersKept(second);

    // Repeating it is harmless and asks nothing more.
    const third = await second.restart();
    await expect(third.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [] });
    expect(third.statusRequests()).toHaveLength(0);
  });

  it.each([
    ['not_found (expired)', (server: FakeServer, receipt: string) => server.expired.add(receipt)],
    [
      'not_found (never received)',
      (server: FakeServer, receipt: string) => delete server.receipts[receipt],
    ],
    [
      'rate-limited',
      (server: FakeServer) =>
        (server.statusFails = () => apiError('RATE_LIMITED', 'Too many.', 429, 60)),
    ],
    ['offline', (server: FakeServer) => (server.statusFails = offline)],
    [
      'an unexpected reply',
      (server: FakeServer) =>
        (server.statusFails = () => new ApiClientError('INVALID_RESPONSE', 'Unexpected.', 200)),
    ],
  ])('%s is never taken as confirmation: files, marker and receipt stay', async (_, change) => {
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        await deletes(server, userId, receipt);
        server.statusFails = offline; // the in-app check gets no answer either
        throw offline();
      },
    });
    await queueWorkout(p);
    await p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });
    const receipt = sentReceipt(p) ?? '';
    delete p.server.statusFails;
    change(p.server, receipt);

    const relaunched = await p.restart();
    await expect(relaunched.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
    expect(relaunched.filesOf(A)).toEqual(QUEUED_A);
    expect(await markerOf(relaunched)).toMatchObject({ confirmed: false });
    expect(await relaunched.vault.load(A)).toBe(receipt);
  });

  it('a check that failed is retried at the next launch', async () => {
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        await deletes(server, userId, receipt);
        server.statusFails = offline;
        throw offline();
      },
    });
    await queueWorkout(p);
    await p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });
    const offlineLaunch = await p.restart();
    await expect(offlineLaunch.deletion.reconcile()).resolves.toEqual({
      cleaned: [],
      waiting: [A],
    });

    delete p.server.statusFails;
    const onlineLaunch = await offlineLaunch.restart();
    await expect(onlineLaunch.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [] });
    expect(onlineLaunch.filesOf(A)).toEqual([]);
  });

  it('coming back to the app checks again, at most every few minutes', async () => {
    const p = await phone({
      onDelete: async (server, userId, receipt) => {
        await deletes(server, userId, receipt);
        server.statusFails = offline;
        throw offline();
      },
    });
    await queueWorkout(p);
    await p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });
    const app = await p.restart();
    await expect(app.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
    expect(app.statusRequests()).toHaveLength(1);

    // Back online, but back in the app within the interval: not asked again.
    delete app.server.statusFails;
    app.clock.now += FOREGROUND_RECONCILE_INTERVAL_MS - 1;
    expect(app.deletion.reconcileIfDue()).toBeNull();
    expect(app.statusRequests()).toHaveLength(1);

    app.clock.now += 1;
    await expect(app.deletion.reconcileIfDue()).resolves.toEqual({ cleaned: [A], waiting: [] });
    expect(app.filesOf(A)).toEqual([]);
    expectOthersKept(app);

    // Nothing left to check: later foregrounds ask nothing.
    app.clock.now += FOREGROUND_RECONCILE_INTERVAL_MS;
    await expect(app.deletion.reconcileIfDue()).resolves.toEqual({ cleaned: [], waiting: [] });
    expect(app.statusRequests()).toHaveLength(2);
  });

  it('the first foreground after launch runs at once', async () => {
    const p = await phone({ signedIn: false });
    await expect(p.deletion.reconcileIfDue()).resolves.toEqual({ cleaned: [], waiting: [] });
  });

  it('a marker without a receipt is kept and nothing is asked', async () => {
    const files = createMemoryStorage({
      ...OTHER_FILES,
      [DELETION_MARKERS_FILE]: [
        { userId: B, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: false },
      ],
    });
    const p = await phone({ files, signedIn: false });
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [B] });
    expect(p.statusRequests()).toHaveLength(0);
    expectOthersKept(p);
  });

  it("each account's receipt answers only for that account; the signed-in one is never asked about", async () => {
    // A deleted, B locked, C signed in now: each has a marker and a receipt on this phone.
    const C = 'c'.repeat(24);
    const ra = testReceipt();
    const rb = testReceipt();
    const rc = testReceipt();
    const server: FakeServer = {
      account: { [A]: 'deleted', [B]: 'locked' },
      revoked: { [A]: true, [B]: true },
      offlineAfterDelete: false,
      receipts: { [ra]: A, [rb]: B, [rc]: C },
      expired: new Set(),
    };
    const at = '2026-12-22T00:00:00.000Z';
    const files = createMemoryStorage({
      ...OTHER_FILES,
      [`pending-workouts-${A}`]: [{ request: { clientId: 'a-queued' }, error: null }],
      [`pending-workouts-${C}`]: [{ request: { clientId: 'c-queued' }, error: null }],
      [DELETION_MARKERS_FILE]: [A, B, C].map((userId) => ({
        userId,
        requestedAt: at,
        confirmed: false,
      })),
    });
    const vault = createMemoryReceiptVault({ [A]: ra, [B]: rb, [C]: rc });
    const p = await phone({ files, server, vault, userId: C });

    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [B, C] });
    expect(p.statusRequests().map((r) => (r.body as { receipt: string }).receipt)).toEqual([
      ra,
      rb,
    ]);
    expect(p.filesOf(A)).toEqual([]);
    expect(p.filesOf(B)).toEqual([`active-workout-${B}`, `pending-workouts-${B}`]);
    expect(p.filesOf(C)).toEqual([`pending-workouts-${C}`]);
    expect([...vault.data.keys()]).toEqual([B, C]);
    const now = p.manager.getState();
    expect(now.status === 'signedIn' && now.user.id).toBe(C);
  });
});

describe('local-only removal and the list of unfinished deletions', () => {
  /** A 503 left A locked; the app was then reopened signed out. */
  async function lockedThenReopened() {
    const p = await phone({ onDelete: locksThenFails });
    await queueWorkout(p);
    await p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });
    return p.restart();
  }

  it('lists unfinished deletions with the last answer, and flags a receipt past 30 days', async () => {
    const p = await lockedThenReopened();
    await expect(p.deletion.localDeletions()).resolves.toEqual([
      {
        userId: A,
        requestedAt: new Date(NOW).toISOString(),
        serverStatus: 'unchecked',
        receiptExpired: false,
        signedIn: false,
      },
    ]);
    await p.deletion.reconcile();
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([{ serverStatus: 'pending' }]);
    p.clock.now += 31 * 86_400_000;
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([{ receiptExpired: true }]);
  });

  it("removes only that account's files, marker and receipt, and asks the server nothing", async () => {
    const p = await lockedThenReopened();
    const before = p.statusRequests().length;
    await expect(p.deletion.removeLocalData(A)).resolves.toEqual({ status: 'removed' });
    expect(p.filesOf(A)).toEqual([]);
    expect(await p.markers.list()).toEqual([]);
    expect(p.vault.data.size).toBe(0);
    expectOthersKept(p);
    expect(p.statusRequests()).toHaveLength(before);
    expect(p.deleteRequests()).toHaveLength(0);
    // The server's account is untouched: it is still locked, not deleted.
    expect(p.server.account[A]).toBe('locked');
    await expect(p.deletion.localDeletions()).resolves.toEqual([]);
  });

  it('touches nothing for an account with no deletion requested on this phone', async () => {
    const p = await phone({ signedIn: false });
    await expect(p.deletion.removeLocalData(B)).resolves.toEqual({ status: 'not-pending' });
    expectOthersKept(p);
  });

  it('never removes the signed-in account, even with a marker', async () => {
    const files = createMemoryStorage({
      ...OTHER_FILES,
      [DELETION_MARKERS_FILE]: [
        { userId: B, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: false },
      ],
    });
    const p = await phone({ files, userId: B });
    // Still listed, flagged as the account in use: signing in does not hide the request.
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([
      { userId: B, signedIn: true, serverStatus: 'unchecked' },
    ]);
    await expect(p.deletion.removeLocalData(B)).resolves.toEqual({ status: 'signed-in' });
    expect(p.filesOf(B)).toEqual([`active-workout-${B}`, `pending-workouts-${B}`]);
    await expect(p.markers.list()).resolves.toHaveLength(1);
  });

  it('signing in again neither cancels nor hides a request, and nothing is removed for it', async () => {
    const p = await lockedThenReopened();
    await p.deletion.reconcile(); // pending
    // The owner signs in to another account on this phone: A's request stays, with its status.
    await p.signInAs(B);
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([
      { userId: A, signedIn: false, serverStatus: 'pending' },
    ]);
    expect(p.filesOf(A)).toEqual(QUEUED_A);
    expect(p.vault.data.has(A)).toBe(true);
  });

  it('tells subscribers after every check, so a changed status is shown even with nothing cleaned', async () => {
    const p = await lockedThenReopened();
    const listener = jest.fn();
    const unsubscribe = p.deletion.subscribe(listener);
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await p.deletion.reconcile();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('lists a deletion confirmed by a later check as settled; never one removed by the user', async () => {
    const p = await lockedThenReopened();
    expect(p.deletion.settledDeletions()).toEqual([]);
    await p.deletion.reconcile(); // still pending: not settled
    expect(p.deletion.settledDeletions()).toEqual([]);
    p.server.account[A] = 'deleted';
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [] });
    expect(p.deletion.settledDeletions()).toEqual([
      { userId: A, requestedAt: new Date(NOW).toISOString() },
    ]);
    await expect(p.deletion.localDeletions()).resolves.toEqual([]);

    const q = await lockedThenReopened();
    await expect(q.deletion.removeLocalData(A)).resolves.toEqual({ status: 'removed' });
    await q.deletion.reconcile();
    expect(q.deletion.settledDeletions()).toEqual([]);
  });

  it('if the files cannot be removed, the marker and receipt stay', async () => {
    const p = await lockedThenReopened();
    const remove = p.files.remove;
    p.files.remove = async (name) => {
      if (name.startsWith('pending-workouts-')) throw new Error('file in use');
      return remove(name);
    };
    await expect(p.deletion.removeLocalData(A)).resolves.toEqual({ status: 'failed' });
    expect(await markerOf(p)).toMatchObject({ confirmed: false });
    expect(p.vault.data.size).toBe(1);
  });

  it('tells subscribers when the list changes', async () => {
    const p = await lockedThenReopened();
    const listener = jest.fn();
    const unsubscribe = p.deletion.subscribe(listener);
    await p.deletion.removeLocalData(A);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await p.deletion.removeLocalData(A);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('late work and other accounts', () => {
  it('an upload still running when the deletion is confirmed cannot bring the queue back', async () => {
    const upload = deferred<never>();
    let uploads = 0;
    const p = await phone({
      logWorkout: () => {
        uploads += 1;
        return uploads === 1 ? Promise.reject(offline()) : upload.promise;
      },
    });
    await queueWorkout(p); // first upload fails offline: queued
    void p.workouts.syncPending(); // second upload hangs
    expect(p.workouts.getState().syncing).toBe(true);

    await expect(
      p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 }),
    ).resolves.toMatchObject({ status: 'deleted' });
    expect(p.filesOf(A)).toEqual([]);

    upload.reject(offline()); // the late answer arrives after the account is gone
    await settle();
    expect(p.filesOf(A)).toEqual([]);
    expect(p.workouts.getState().status).toBe('signedOut');
  });

  it('a confirmation that arrives after switching accounts leaves the new account alone', async () => {
    const answer = deferred<unknown>();
    const p = await phone({
      onDelete: async (server) => {
        const reply = await answer.promise;
        server.account[A] = 'deleted';
        return reply;
      },
    });
    await queueWorkout(p);
    const pending = p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 1 });
    await settle();

    await p.manager.signOut();
    await p.signInAs(B);
    expect(p.workouts.getState().status).toBe('ready');
    answer.resolve({ deleted: true });

    await expect(pending).resolves.toEqual({ status: 'deleted', localCleanup: 'complete' });
    const now = p.manager.getState();
    expect(now.status === 'signedIn' && now.user.id).toBe(B);
    expect(p.filesOf(A)).toEqual([]);
    expect(p.filesOf(B)).toEqual([`active-workout-${B}`, `pending-workouts-${B}`]);
    expect(p.files.data.get('unrelated-setting')).toBe(JSON.stringify({ keep: true }));
  });

  it("deleting one account never removes another account's files on the same phone", async () => {
    const p = await phone({ userId: B });
    await expect(
      p.deletion.deleteAccount({ ...DELETE, acknowledgedUnsynced: 2 }),
    ).resolves.toMatchObject({ status: 'deleted' });
    expect(p.filesOf(B)).toEqual([]);
    expect(p.files.data.get('unrelated-setting')).toBe(JSON.stringify({ keep: true }));
  });
});

describe('keeping the account (the explicit, authenticated cancellation)', () => {
  /** Signed in as A with an unconfirmed deletion of A requested on this phone. */
  async function signedInWithRequest(confirmed = false) {
    const files = createMemoryStorage({
      ...OTHER_FILES,
      [`pending-workouts-${A}`]: [{ request: { clientId: 'a-queued' }, error: null }],
      [DELETION_MARKERS_FILE]: [{ userId: A, requestedAt: '2026-12-22T00:00:00.000Z', confirmed }],
    });
    const vault = createMemoryReceiptVault({ [A]: testReceipt() });
    return phone({ files, vault });
  }

  it('signing in alone keeps the request', async () => {
    const p = await signedInWithRequest();
    await p.deletion.reconcile();
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([
      { userId: A, signedIn: true },
    ]);
    expect(p.vault.data.has(A)).toBe(true);
  });

  it('after the server accepts the session of an active account, forgets the request and keeps the workouts', async () => {
    const p = await signedInWithRequest();
    const listener = jest.fn();
    p.deletion.subscribe(listener);
    await expect(p.deletion.keepAccount()).resolves.toEqual({ status: 'kept' });
    await expect(p.markers.list()).resolves.toEqual([]);
    expect(p.vault.data.has(A)).toBe(false);
    expect(p.filesOf(A)).toEqual(QUEUED_A); // the workouts stay
    expect(p.statusRequests()).toHaveLength(0); // the account in use is never asked about
    expect(listener).toHaveBeenCalled();
    expectOthersKept(p);
    expect(p.manager.getState().status).toBe('signedIn');
    await expect(p.deletion.localDeletions()).resolves.toEqual([]);
  });

  it('changes nothing when the server cannot be reached', async () => {
    const p = await signedInWithRequest();
    p.server.meFails = offline;
    await expect(p.deletion.keepAccount()).resolves.toEqual({
      status: 'not-confirmed',
      message: KEEP_MESSAGES.notConfirmed,
    });
    await expect(p.markers.list()).resolves.toHaveLength(1);
    expect(p.vault.data.has(A)).toBe(true);
    expect(p.statusRequests()).toHaveLength(0);
  });

  it('changes nothing when the server refuses the session (a locked or deleted account)', async () => {
    const p = await signedInWithRequest();
    p.server.account[A] = 'locked';
    p.server.revoked[A] = true;
    await expect(p.deletion.keepAccount()).resolves.toEqual({
      status: 'not-confirmed',
      message: KEEP_MESSAGES.ended,
    });
    await expect(p.markers.list()).resolves.toHaveLength(1);
    expect(p.vault.data.has(A)).toBe(true);
    expect(p.statusRequests()).toHaveLength(0);
  });

  it('refuses without a request for the signed-in account, a confirmed deletion, or no sign-in', async () => {
    const none = await phone();
    await expect(none.deletion.keepAccount()).resolves.toEqual({ status: 'not-pending' });

    const done = await signedInWithRequest(true);
    await expect(done.deletion.keepAccount()).resolves.toEqual({ status: 'not-pending' });
    await expect(done.markers.list()).resolves.toHaveLength(1);

    const out = await signedInWithRequest();
    await out.manager.signOut();
    await expect(out.deletion.keepAccount()).resolves.toEqual({ status: 'signed-out' });
    await expect(out.markers.list()).resolves.toHaveLength(1);
  });

  it("never forgets another account's request", async () => {
    const files = createMemoryStorage({
      ...OTHER_FILES,
      [DELETION_MARKERS_FILE]: [
        { userId: B, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: false },
      ],
    });
    const p = await phone({ files });
    await expect(p.deletion.keepAccount()).resolves.toEqual({ status: 'not-pending' });
    await expect(p.markers.list()).resolves.toHaveLength(1);
  });
});

describe('forgetAccount', () => {
  it("removes only that account's two files, and is safe to repeat", async () => {
    const p = await phone();
    await queueWorkout(p);
    await p.manager.signOut();
    expect(p.filesOf(A)).toEqual(QUEUED_A); // signing out keeps them

    await p.workouts.forgetAccount(A);
    await p.workouts.forgetAccount(A); // already gone: no error
    expect(p.filesOf(A)).toEqual([]);
    expectOthersKept(p);
  });

  it('refuses the account that is signed in, so no later save can recreate its files', async () => {
    const p = await phone();
    await queueWorkout(p);
    await expect(p.workouts.forgetAccount(A)).rejects.toThrow('Sign the account out');
    expect(p.filesOf(A)).toEqual(QUEUED_A);
  });
});

describe('hasLocalDeletions', () => {
  it('says whether any unfinished request is on this phone, and rejects when it cannot tell', async () => {
    const none = await phone({ signedIn: false });
    await expect(none.deletion.hasLocalDeletions()).resolves.toBe(false);

    const files = createMemoryStorage({
      ...OTHER_FILES,
      [DELETION_MARKERS_FILE]: [
        { userId: B, requestedAt: '2026-12-22T00:00:00.000Z', confirmed: false },
      ],
    });
    const some = await phone({ files, signedIn: false });
    await expect(some.deletion.hasLocalDeletions()).resolves.toBe(true);
    expect(some.statusRequests()).toHaveLength(0); // read only: the server is not asked

    jest.spyOn(some.markers, 'list').mockRejectedValueOnce(new Error('unreadable'));
    await expect(some.deletion.hasLocalDeletions()).rejects.toThrow('unreadable');
  });
});

describe('deletion markers', () => {
  it('adds one entry per account, confirms and removes it, and deletes the file when empty', async () => {
    const files = createMemoryStorage();
    const markers = createDeletionMarkers(files, () => NOW);
    await markers.add(A);
    await markers.add(B);
    await markers.add(A); // a repeated request replaces the earlier entry
    await markers.confirm(A);
    expect(await markers.list()).toEqual([
      { userId: B, requestedAt: new Date(NOW).toISOString(), confirmed: false },
      { userId: A, requestedAt: new Date(NOW).toISOString(), confirmed: true },
    ]);
    await Promise.all([markers.remove(A), markers.remove(B), markers.remove(B)]);
    expect(files.data.has(DELETION_MARKERS_FILE)).toBe(false);
  });
});

describe('status checks after a relaunch', () => {
  const timedOut = () => new ApiClientError('TIMEOUT', 'The server took too long to respond.');
  const RECEIPT = 'r'.repeat(43);

  /** A slow server: answers `status` after `delayMs`, or never if the request is aborted first. */
  function slowFetch(delayMs: number, status = 'deleted') {
    return jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(
            () =>
              resolve({
                ok: true,
                status: 200,
                headers: { get: () => null },
                json: async () => ({ status }),
              }),
            delayMs,
          );
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        }),
    ) as unknown as typeof fetch & jest.Mock;
  }

  it('waits up to 30 seconds: an answer after 12 seconds is still an answer', async () => {
    expect(DELETION_STATUS_TIMEOUT_MS).toBe(30_000);
    jest.useFakeTimers();
    try {
      const fetchImpl = slowFetch(12_000);
      const answer = checkDeletionStatus(RECEIPT, { baseUrl: 'http://fito.test', fetchImpl });
      await jest.advanceTimersByTimeAsync(12_000);
      await expect(answer).resolves.toBe('deleted');
      const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(`http://fito.test${STATUS_PATH}`);
      expect(init.method).toBe('POST');
      expect(init.headers).not.toHaveProperty('Authorization'); // public: never a token
    } finally {
      jest.useRealTimers();
    }
  });

  it('gives up only after 30 seconds, as a timeout', async () => {
    jest.useFakeTimers();
    try {
      const answer = checkDeletionStatus(RECEIPT, {
        baseUrl: 'http://fito.test',
        fetchImpl: slowFetch(60_000),
      });
      const outcome = expect(answer).rejects.toMatchObject({ code: 'TIMEOUT' });
      let settled = false;
      void answer.catch(() => undefined).finally(() => (settled = true));
      await jest.advanceTimersByTimeAsync(DELETION_STATUS_TIMEOUT_MS - 1);
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await outcome;
    } finally {
      jest.useRealTimers();
    }
  });

  /**
   * A deletion requested on this phone, unconfirmed, with its receipt and A's workouts, and the
   * app reopened with A's session still stored: `bootstrap` has not run yet.
   */
  async function reopened(account: 'deleted' | 'active') {
    const receipt = testReceipt();
    const server: FakeServer = {
      account: account === 'deleted' ? { [A]: 'deleted' } : {},
      revoked: account === 'deleted' ? { [A]: true } : {},
      offlineAfterDelete: false,
      receipts: { [receipt]: A },
      expired: new Set(),
    };
    const files = createMemoryStorage({
      ...OTHER_FILES,
      [`pending-workouts-${A}`]: [{ request: { clientId: 'a-queued' }, error: null }],
      [DELETION_MARKERS_FILE]: [
        { userId: A, requestedAt: new Date(NOW).toISOString(), confirmed: false },
      ],
    });
    const vault = createMemoryReceiptVault({ [A]: receipt });
    const p = await phone({ files, server, vault, signedIn: false, bootstrap: false });
    p.storeToken('refresh-kept'.padEnd(43, 'x'));
    return { p, receipt };
  }

  const notice = (p: Phone) => {
    const s = p.manager.getState();
    return s.status === 'signedOut' ? (s.notice ?? null) : s.status;
  };

  it('a timed-out check is recorded as a failed check, never as confirmation', async () => {
    const { p, receipt } = await reopened('deleted');
    await p.manager.bootstrap();
    p.server.statusFails = timedOut;
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([
      { userId: A, serverStatus: 'unknown' },
    ]);
    expect(await markerOf(p)).toMatchObject({ confirmed: false });
    expect(p.filesOf(A)).toEqual(QUEUED_A);
    expect(await p.vault.load(A)).toBe(receipt);
    expect(notice(p)).toBe(SESSION_ENDED);
    // Only the error code is reported, never the receipt.
    expect(p.onCheckFailed.mock.calls).toEqual([['TIMEOUT']]);
    expect(JSON.stringify(p.onCheckFailed.mock.calls)).not.toContain(receipt);
  });

  it('a later answer replaces the failed check, and subscribers are told each time', async () => {
    const { p } = await reopened('active');
    p.server.refreshFails = offline; // A's session cannot be resumed, so A is not signed in
    await p.manager.bootstrap();
    const seen: string[] = [];
    p.deletion.subscribe(() => {
      void p.deletion.localDeletions().then((list) => seen.push(list[0]?.serverStatus ?? 'none'));
    });
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([
      { serverStatus: 'unchecked' },
    ]);

    p.server.statusFails = timedOut;
    await p.deletion.reconcile();
    await settle();
    expect(seen).toEqual(['unknown']);

    delete p.server.statusFails;
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [], waiting: [A] });
    await settle();
    expect(seen).toEqual(['unknown', 'not_found']);
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([
      { serverStatus: 'not_found' },
    ]);
    expect(p.filesOf(A)).toEqual(QUEUED_A);
  });

  it('launch reconciliation waits for the stored session to finish loading', async () => {
    const { p } = await reopened('deleted');
    expect(p.manager.getState().status).toBe('loading');
    const launch = p.deletion.reconcile();
    await settle();
    expect(p.statusRequests()).toHaveLength(0); // nothing asked while the session is unknown
    expect(await markerOf(p)).toMatchObject({ confirmed: false });

    await p.manager.bootstrap(); // the server refuses A's session: A is not signed in
    await expect(launch).resolves.toEqual({ cleaned: [A], waiting: [] });
    expect(p.statusRequests()).toHaveLength(1);
    expect(p.filesOf(A)).toEqual([]);
    expectOthersKept(p);
  });

  it('a session restored at launch is never asked about, at launch or on return to the app', async () => {
    const { p, receipt } = await reopened('active');
    const slowRefresh = deferred<void>();
    p.server.refreshGate = slowRefresh.promise;
    // As in the root layout: both start at launch, and resuming the session is slow.
    const resuming = p.manager.bootstrap();
    const launch = p.deletion.reconcile();
    const foreground = p.deletion.reconcileIfDue(); // throttled: the launch check just ran
    expect(foreground).toBeNull();
    await settle();
    expect(p.manager.getState().status).toBe('loading');
    expect(p.statusRequests()).toHaveLength(0);

    slowRefresh.resolve();
    await resuming;
    expect(p.manager.getState()).toMatchObject({ status: 'signedIn', user: { id: A } });
    await expect(launch).resolves.toEqual({ cleaned: [], waiting: [A] });

    p.clock.now += FOREGROUND_RECONCILE_INTERVAL_MS;
    await expect(p.deletion.reconcileIfDue()).resolves.toEqual({ cleaned: [], waiting: [A] });
    expect(p.statusRequests()).toHaveLength(0);
    expect(p.onCheckFailed).not.toHaveBeenCalled();
    await expect(p.deletion.localDeletions()).resolves.toMatchObject([
      { userId: A, signedIn: true, serverStatus: 'unchecked' },
    ]);
    expect(p.filesOf(A)).toEqual(QUEUED_A);
    expect(await p.vault.load(A)).toBe(receipt);
  });

  it('a revoked session and a confirmed deletion show the deletion notice (session ended first)', async () => {
    const { p } = await reopened('deleted');
    await p.manager.bootstrap();
    expect(notice(p)).toBe(SESSION_ENDED);
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [] });
    await settle();
    expect(notice(p)).toBe(ACCOUNT_DELETED_NOTICE);
  });

  it('the same when the receipt confirms the deletion before the session has ended', async () => {
    const { p } = await reopened('deleted');
    p.server.refreshFails = offline;
    await p.manager.bootstrap();
    expect(p.manager.getState().status).toBe('unreachable');
    await expect(p.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [] });
    await settle();
    expect(p.manager.getState().status).toBe('unreachable'); // no notice to replace yet

    delete p.server.refreshFails;
    await p.manager.bootstrap(); // the retry: the server refuses the session
    await settle();
    expect(notice(p)).toBe(ACCOUNT_DELETED_NOTICE);
  });

  it('never replaces an unrelated notice, or the notice of a session started since', async () => {
    const other = 'Your password was changed. Sign in again.';
    const { p } = await reopened('deleted');
    await p.manager.bootstrap();
    await p.manager.endSession(other);
    await p.deletion.reconcile();
    await settle();
    expect(notice(p)).toBe(other);

    const { p: q } = await reopened('deleted');
    q.server.refreshFails = offline;
    await q.manager.bootstrap();
    await expect(q.deletion.reconcile()).resolves.toEqual({ cleaned: [A], waiting: [] });
    await q.signInAs(B); // another account signs in, and its own session later ends
    await q.manager.endSession(SESSION_ENDED);
    await settle();
    expect(notice(q)).toBe(SESSION_ENDED);
  });
});
