/**
 * Account deletion from the app (POST /api/v1/me/delete). The screen comes in stage 2d-3; this is
 * the request and what happens on the phone around it.
 *
 * - Workouts not yet on the server are lost with the account, so the request is not sent until
 *   the caller has acknowledged at least as many unsynced workouts as there are.
 * - Before the request goes out, a deletion marker for the account is saved on the phone
 *   (./deletion-markers.ts), so an answer lost to a closed app or a dropped connection is not
 *   forgotten, and a deletion receipt is saved in secure storage (./deletion-receipts.ts) and sent
 *   with the request. A retry reuses the account's receipt.
 * - Success is reported only after the server confirms that nothing of the account is left.
 *   Then the marker is confirmed, the session ends (the token, in-memory data and photo caches go,
 *   as on every sign-out) and the account's workout files are deleted. If deleting the files
 *   fails, the confirmed marker stays and `reconcile` (run at every launch) tries again.
 * - Without that confirmation the workout files and the marker stay: a deletion the server could
 *   not finish (503), no answer, or an unexpected one. When the session may have been revoked
 *   (503, or no answer), FITO asks the server whether it still is, and signs out if it was, so the
 *   app never looks signed in to a session the server has ended.
 * - Once the session has ended, the receipt is the only way to learn the outcome: FITO asks
 *   POST /api/v1/account-deletions/status right away and at every launch (`reconcile`). Only
 *   `deleted` counts as confirmation. `pending`, `not_found` (also what an expired receipt gets)
 *   and no answer keep the files and the marker.
 * - Limitation: the server keeps a receipt for 30 days. If this phone gets no `deleted` answer in
 *   that time (it stays offline, or the app is not opened), every later check gets `not_found`,
 *   and the account's workout files and marker stay on the phone until the app is reinstalled or
 *   its data cleared. They are never deleted on a guess. A way for the user to remove them by hand
 *   is left to the Delete account screen (stage 2d-3).
 */
import {
  deleteAccountRequestSchema,
  deleteAccountResponseSchema,
  deletionStatusResponseSchema,
  type DeletionStatusResponse,
} from '@fito/shared';
import { ApiClientError, apiRequest } from '../api/client';
import { describeError } from '../api/errors';
import { session, type AuthorizedRequest, type SessionState } from '../auth/session';
import {
  activeWorkoutStore,
  unsyncedWorkouts,
  type ActiveWorkoutState,
  type UnsyncedWorkouts,
} from '../training/active-workout';
import { createFileStorage } from '../training/storage';
import { createDeletionMarkers, type DeletionMarkers } from './deletion-markers';
import {
  createSecureReceiptVault,
  newDeletionReceipt,
  type ReceiptVault,
} from './deletion-receipts';

export type DeletionStatus = DeletionStatusResponse['status'];

/** Shown on the welcome screen after a confirmed deletion. */
export const ACCOUNT_DELETED_NOTICE = 'Your FITO account has been deleted.';

/**
 * The server checks the password and deletes and verifies every record before it answers, which
 * can take longer than an ordinary request. Giving up early would leave the outcome unknown.
 */
export const DELETE_TIMEOUT_MS = 60_000;

/**
 * Coming back to the app checks again at most this often. The server allows 10 status checks per
 * receipt per 15 minutes; switching apps should never use them up.
 */
export const FOREGROUND_RECONCILE_INTERVAL_MS = 5 * 60_000;

export const DELETION_MESSAGES = {
  notSent: "FITO couldn't prepare this phone for the deletion, so nothing was sent. Try again.",
  unknown:
    "FITO couldn't confirm whether your account was deleted. Check your connection and try again.",
  sessionEnded:
    'Your session ended before FITO could confirm the deletion. Sign in again to check: if the account still exists, you can delete it from Profile.',
} as const;

/** After a 503 or no answer: what the server says about the session now. */
export type SessionCheck =
  /** The server still accepts it: deletion did not start (or not yet). Still signed in. */
  | 'active'
  /** The server ended it (the account is locked or gone). Signed out on this phone too. */
  | 'ended'
  /** No answer either: nothing is changed. */
  | 'unknown';

export type DeleteAccountResult =
  /** The server confirmed it. `localCleanup` says whether every workout file went too. */
  | { status: 'deleted'; localCleanup: 'complete' | 'incomplete' }
  /** Unsynced workouts were not acknowledged (or more appeared). Nothing was sent. */
  | { status: 'unsynced'; unsynced: Extract<UnsyncedWorkouts, { status: 'known' }> }
  /** This account's workout files are still loading. Nothing was sent. */
  | { status: 'checking' }
  /** The deletion marker could not be saved. Nothing was sent. */
  | { status: 'not-sent'; message: string }
  /** The password or the confirmation phrase is missing or wrong in the form. Nothing was sent. */
  | { status: 'invalid'; message: string }
  /** 403: a wrong password, or an account that cannot be deleted from the app. Still signed in. */
  | { status: 'refused'; message: string }
  | { status: 'rate-limited'; message: string; retryAfterSeconds?: number }
  /** 503: not finished. Nothing local goes; `session` says whether the server ended the session. */
  | { status: 'incomplete'; message: string; session: SessionCheck }
  /** No confirmed answer, and the session is still accepted or could not be checked. */
  | { status: 'unknown'; message: string; session: Exclude<SessionCheck, 'ended'> }
  /** No session, or it ended during or after the request. */
  | { status: 'signed-out'; message: string };

export interface DeleteAccountInput {
  password: string;
  /** What the user typed: must be exactly DELETE. */
  confirm: string;
  /** How many unsynced workouts the user was warned about and agreed to lose. */
  acknowledgedUnsynced: number;
}

export interface ReconcileResult {
  /** Accounts whose confirmed deletion has now been cleaned up on this phone. */
  cleaned: string[];
  /** Accounts still waiting: unconfirmed, or their files could not be deleted yet. */
  waiting: string[];
}

export interface AccountDeletionDeps {
  authorized: <T>(req: AuthorizedRequest<T>) => Promise<T>;
  getSession: () => SessionState;
  endSession: (notice?: string) => Promise<void>;
  workouts: {
    getState: () => ActiveWorkoutState;
    forgetAccount: (userId: string) => Promise<void>;
  };
  markers: DeletionMarkers;
  receipts: ReceiptVault;
  /** A new receipt from the secure random generator. Throws if it cannot make one. */
  newReceipt: () => string;
  /** POST /api/v1/account-deletions/status. Throws ApiClientError when there is no answer. */
  checkDeletion: (receipt: string) => Promise<DeletionStatus>;
  now?: () => number;
}

export function createAccountDeletion(deps: AccountDeletionDeps) {
  let inflight: Promise<unknown> | null = null;
  /** One deletion or reconciliation at a time; a second call while one runs joins it. */
  const exclusive = <T>(task: () => Promise<T>): Promise<T> => {
    // Starts at once when nothing else runs, so its checks see the state as it is now.
    const next = inflight ? inflight.then(task, task) : task();
    const current = next.finally(() => {
      if (inflight === current) inflight = null;
    });
    inflight = current;
    return next;
  };
  let pendingDelete: Promise<DeleteAccountResult> | null = null;
  const now = deps.now ?? Date.now;
  let lastReconcile: number | null = null;

  const signedInAs = (userId: string) => {
    const s = deps.getSession();
    return s.status === 'signedIn' && s.user.id === userId;
  };

  /** Drops the marker, then the receipt (a leftover receipt grants nothing; a marker without one could never be confirmed). */
  async function forget(userId: string): Promise<void> {
    await deps.markers.remove(userId).catch(() => undefined); // retried at the next launch
    await deps.receipts.remove(userId);
  }

  /** Deletes the account's workout files, then its marker and receipt. False if the files remain. */
  async function cleanUp(userId: string): Promise<boolean> {
    if (signedInAs(userId)) return false; // never the account in use
    try {
      await deps.workouts.forgetAccount(userId);
    } catch {
      return false;
    }
    await forget(userId);
    return true;
  }

  /** The server's answer for this receipt, or null when there is none. */
  async function statusOf(receipt: string | null): Promise<DeletionStatus | null> {
    if (!receipt) return null;
    try {
      return await deps.checkDeletion(receipt);
    } catch {
      return null; // no answer, rate-limited, or not understood: nothing is concluded
    }
  }

  /** The server confirmed the deletion: record it, end the session and clean up. */
  async function confirmed(userId: string): Promise<DeleteAccountResult> {
    // Recorded first, so the clean-up is finished later if this phone stops halfway.
    await deps.markers.confirm(userId).catch(() => undefined);
    // End this account's session (or set the notice, if it already ended) unless another account
    // has signed in since. Sign-out swallows its own clean-up errors; the account is gone either
    // way, so nothing here may hide it.
    const s = deps.getSession();
    if (s.status === 'signedOut' || signedInAs(userId))
      await deps.endSession(ACCOUNT_DELETED_NOTICE).catch(() => undefined);
    return { status: 'deleted', localCleanup: (await cleanUp(userId)) ? 'complete' : 'incomplete' };
  }

  /** Asks the server whether this session still exists (GET /me). Signs out if it does not. */
  async function checkSession(userId: string, notice: string): Promise<SessionCheck> {
    try {
      await deps.authorized({ method: 'GET', path: '/api/v1/me', schema: null });
      return 'active';
    } catch (error) {
      if (!(error instanceof ApiClientError) || error.code !== 'UNAUTHENTICATED') return 'unknown';
      // The refresh was refused, so the session manager has signed out. Say why, unless another
      // account has signed in since.
      const s = deps.getSession();
      if (s.status === 'signedOut' || signedInAs(userId))
        await deps.endSession(notice).catch(() => undefined);
      return 'ended';
    }
  }

  async function run(input: DeleteAccountInput): Promise<DeleteAccountResult> {
    const s = deps.getSession();
    if (s.status !== 'signedIn') return { status: 'signed-out', message: 'Sign in to continue.' };
    const userId = s.user.id;

    const unsynced = unsyncedWorkouts(deps.workouts.getState());
    if (unsynced.status === 'checking') return { status: 'checking' };
    if (unsynced.total > input.acknowledgedUnsynced) return { status: 'unsynced', unsynced };

    const body = deleteAccountRequestSchema.safeParse({
      password: input.password,
      confirm: input.confirm,
    });
    if (!body.success) {
      return { status: 'invalid', message: body.error.issues[0]?.message ?? 'Check the form.' };
    }

    // Saved before sending: if the answer never arrives, this phone still knows it asked, and
    // can ask the server about it with the receipt.
    let earlierRequest: boolean;
    let receipt: string;
    try {
      earlierRequest = (await deps.markers.list()).some((m) => m.userId === userId);
      const existing = await deps.receipts.load(userId);
      if (existing) receipt = existing;
      else {
        receipt = deps.newReceipt();
        await deps.receipts.save(userId, receipt);
      }
      await deps.markers.add(userId);
    } catch {
      return { status: 'not-sent', message: DELETION_MESSAGES.notSent };
    }

    try {
      await deps.authorized({
        method: 'POST',
        path: '/api/v1/me/delete',
        body: { ...body.data, receipt },
        schema: deleteAccountResponseSchema,
        timeoutMs: DELETE_TIMEOUT_MS,
      });
    } catch (error) {
      return failure(error, userId, receipt, earlierRequest);
    }
    return confirmed(userId);
  }

  async function failure(
    error: unknown,
    userId: string,
    receipt: string,
    earlierRequest: boolean,
  ): Promise<DeleteAccountResult> {
    /** The server answered that nothing was deleted: the marker and receipt of this attempt can go. */
    const notStarted = async (result: DeleteAccountResult) => {
      // An earlier attempt may still have deleted the account, so its marker and receipt stay.
      if (!earlierRequest) await forget(userId);
      return result;
    };
    /** The session has ended: only the receipt can tell whether the account went with it. */
    const ended = async (): Promise<DeleteAccountResult> =>
      (await statusOf(receipt)) === 'deleted'
        ? confirmed(userId)
        : { status: 'signed-out', message: DELETION_MESSAGES.sessionEnded };
    /** No confirmation either way: keep everything, but do not pretend the session is valid. */
    const unconfirmed = async (): Promise<DeleteAccountResult> => {
      const check = await checkSession(userId, DELETION_MESSAGES.sessionEnded);
      return check === 'ended'
        ? ended()
        : { status: 'unknown', message: DELETION_MESSAGES.unknown, session: check };
    };

    if (!(error instanceof ApiClientError) || error.isConnectivity) return unconfirmed();
    switch (error.code) {
      case 'FORBIDDEN':
        return notStarted({ status: 'refused', message: error.message });
      case 'VALIDATION_ERROR':
        return notStarted({ status: 'invalid', message: error.message });
      case 'RATE_LIMITED':
        return notStarted({
          status: 'rate-limited',
          message: describeError(error),
          ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
        });
      case 'SERVICE_UNAVAILABLE': {
        // Usually the account is locked and every session revoked; but a 503 can also come before
        // the lock. Ask the server instead of assuming either.
        const check = await checkSession(userId, error.message);
        return { status: 'incomplete', message: error.message, session: check };
      }
      case 'UNAUTHENTICATED':
        // The session manager has already signed out (the refresh was refused). That also happens
        // when an earlier attempt did delete the account: only the receipt can say so.
        return ended();
      default:
        return unconfirmed();
    }
  }

  return {
    /** Deletes the signed-in account. A second call while one is running joins it. */
    deleteAccount(input: DeleteAccountInput): Promise<DeleteAccountResult> {
      pendingDelete ??= exclusive(() => run(input)).finally(() => {
        pendingDelete = null;
      });
      return pendingDelete;
    },

    /**
     * Run at launch. Finishes clean-ups the server has confirmed, and asks the server about each
     * unconfirmed deletion with its receipt. Files go only for a confirmed deletion; everything
     * else (pending, not_found, no answer, no receipt) is kept for the next launch. The signed-in
     * account is never touched.
     */
    reconcile(): Promise<ReconcileResult> {
      lastReconcile = now();
      return exclusive(async () => {
        const result: ReconcileResult = { cleaned: [], waiting: [] };
        const markers = await deps.markers.list().catch(() => []);
        for (const { userId, confirmed: known } of markers) {
          let done = false;
          if (!signedInAs(userId)) {
            const isDeleted =
              known || (await statusOf(await deps.receipts.load(userId))) === 'deleted';
            if (isDeleted && !known) await deps.markers.confirm(userId).catch(() => undefined);
            done = isDeleted && (await cleanUp(userId));
          }
          (done ? result.cleaned : result.waiting).push(userId);
        }
        return result;
      });
    },

    /**
     * For the app coming back to the foreground: `reconcile`, unless it ran in the last
     * FOREGROUND_RECONCILE_INTERVAL_MS. Null when skipped.
     */
    reconcileIfDue(): Promise<ReconcileResult> | null {
      if (lastReconcile !== null && now() - lastReconcile < FOREGROUND_RECONCILE_INTERVAL_MS)
        return null;
      return this.reconcile();
    },
  };
}

export type AccountDeletion = ReturnType<typeof createAccountDeletion>;

export const accountDeletion: AccountDeletion = createAccountDeletion({
  authorized: (req) => session.authorized(req),
  getSession: session.getState,
  endSession: session.endSession,
  workouts: activeWorkoutStore,
  markers: createDeletionMarkers(createFileStorage()),
  receipts: createSecureReceiptVault(),
  newReceipt: () => newDeletionReceipt(),
  // Public: the account's sessions have ended by the time this is asked.
  checkDeletion: async (receipt) =>
    (
      await apiRequest({
        method: 'POST',
        path: '/api/v1/account-deletions/status',
        body: { receipt },
        schema: deletionStatusResponseSchema,
      })
    ).status,
});
