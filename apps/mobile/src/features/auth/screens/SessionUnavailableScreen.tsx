import { WifiOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { accountDeletion, type AccountDeletion } from '@/lib/account/delete-account';
import { session } from '@/lib/auth/session';
import { useSession } from '@/lib/auth/useSession';
import { Button, EmptyState } from '@/ui';
import { AuthScreen } from '../components/AuthScreen';

export const PENDING_DELETION_NOTE =
  "A deletion requested on this phone hasn't been confirmed yet.";
const ACCOUNT_SAFE_NOTE = 'Your account is safe.';

/**
 * Shown at launch when a saved session exists but the server cannot be reached to resume it.
 * "Your account is safe" is said only once this phone is known to hold no unfinished deletion
 * request: with one, the account may already be gone, and if the records cannot be read (or are
 * still being read) nothing is promised either way.
 */
export function SessionUnavailableScreen({
  deletion = accountDeletion,
}: {
  /** For tests: the deletion module whose records to check. */
  deletion?: AccountDeletion;
} = {}) {
  const state = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [deletionRequested, setDeletionRequested] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    deletion.hasLocalDeletions().then(
      (found) => live && setDeletionRequested(found),
      () => live && setDeletionRequested(null), // unknown: no promise about the account
    );
    return () => {
      live = false;
    };
  }, [deletion]);
  const message =
    state.status === 'unreachable' ? state.message : 'FITO could not reach the server.';
  const note =
    deletionRequested === false
      ? ` ${ACCOUNT_SAFE_NOTE}`
      : deletionRequested
        ? ` ${PENDING_DELETION_NOTE}`
        : '';

  return (
    <AuthScreen title="Can't reach FITO" testID="session-unavailable-screen">
      <EmptyState
        icon={WifiOff}
        title="You are still signed in"
        message={`${message} Check your connection, then try again.${note}`}
      />
      <Button
        label="Try again"
        size="lg"
        loading={retrying}
        onPress={async () => {
          setRetrying(true);
          try {
            await session.bootstrap();
          } finally {
            setRetrying(false);
          }
        }}
        testID="session-retry"
      />
      <Button
        label="Sign out"
        variant="ghost"
        loading={signingOut}
        onPress={async () => {
          setSigningOut(true);
          await session.signOut();
        }}
        testID="session-sign-out"
      />
    </AuthScreen>
  );
}
