/**
 * What the Delete account screen says for each outcome. Kept apart from the screen so every
 * outcome can be checked without rendering. Success is said only for `deleted`, which the
 * deletion module returns only once the server confirmed it.
 */
import type { DeleteAccountResult, LocalDeletion } from '@/lib/account/delete-account';

export type DeleteOutcomeView =
  | { kind: 'deleted'; localCleanup: 'complete' | 'incomplete' }
  /** Still on the screen: show this banner. */
  | { kind: 'banner'; tone: 'error' | 'info'; message: string; clearPassword?: boolean }
  /** The session ended: the app is moving to the welcome screen, which explains why. */
  | { kind: 'signed-out' }
  /** More workouts not yet uploaded appeared: ask for the acknowledgement again. */
  | { kind: 'unsynced'; total: number };

export const SCREEN_MESSAGES = {
  checking:
    'FITO is still checking this phone for workouts not yet uploaded. Try again in a moment.',
  unsyncedAgain:
    'Another workout is waiting to upload since you confirmed. Check the box again to continue.',
  notSure:
    'Nothing on this phone was deleted, and your account may still exist. Try again when you have a connection.',
} as const;

export function describeDeleteResult(result: DeleteAccountResult): DeleteOutcomeView {
  switch (result.status) {
    case 'deleted':
      return { kind: 'deleted', localCleanup: result.localCleanup };
    case 'unsynced':
      return { kind: 'unsynced', total: result.unsynced.total };
    case 'checking':
      return { kind: 'banner', tone: 'info', message: SCREEN_MESSAGES.checking };
    case 'refused':
      return { kind: 'banner', tone: 'error', message: result.message, clearPassword: true };
    case 'invalid':
    case 'not-sent':
    case 'rate-limited':
      return { kind: 'banner', tone: 'error', message: result.message };
    case 'incomplete':
      return result.session === 'ended'
        ? { kind: 'signed-out' }
        : { kind: 'banner', tone: 'error', message: result.message };
    case 'unknown':
      return {
        kind: 'banner',
        tone: 'error',
        message: `${result.message} ${SCREEN_MESSAGES.notSure}`,
      };
    case 'signed-out':
      return { kind: 'signed-out' };
  }
}

/** When FITO asks the server again; matches `reconcile` at launch and `reconcileIfDue` on return. */
export const STATUS_CHECK_TIMING =
  'FITO checks with its server when the app opens and when you return to it, at most once every five minutes.';

/**
 * What the app says about one unfinished deletion. Never that it was deleted: the server confirmed
 * it, and only the clean-up on this phone is left.
 */
export function describeLocalDeletion(item: LocalDeletion): string {
  if (item.signedIn && item.serverStatus !== 'deleted')
    return "This is the account you're signed in to. FITO hasn't confirmed this deletion, and signing in didn't cancel or finish it, so this account's workouts stay on this phone. If you still want it deleted, use Delete account in Profile; to keep it, choose Keep my account.";
  if (item.serverStatus === 'deleted')
    return "FITO's server confirmed this deletion. FITO is finishing removing its workouts from this phone and will try again automatically.";
  if (item.serverStatus === 'pending')
    return "FITO's server is still finishing this deletion. Signing in to that account with its password finishes it.";
  if (item.receiptExpired)
    return 'More than 30 days have passed, so the server can no longer confirm this request. The account may or may not still exist.';
  if (item.serverStatus === 'not_found')
    return 'The server has no record of this deletion finishing, so the account may still exist. Sign in to check: you can delete it from Profile.';
  if (item.serverStatus === 'unchecked')
    return "FITO hasn't checked this deletion with its server yet.";
  return "FITO couldn't reach its server to check this deletion yet.";
}
