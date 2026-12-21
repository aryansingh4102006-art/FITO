import { WifiOff } from 'lucide-react-native';
import { useState } from 'react';
import { session } from '@/lib/auth/session';
import { useSession } from '@/lib/auth/useSession';
import { Button, EmptyState } from '@/ui';
import { AuthScreen } from '../components/AuthScreen';

/** Shown at launch when a saved session exists but the server cannot be reached to resume it. */
export function SessionUnavailableScreen() {
  const state = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const message =
    state.status === 'unreachable' ? state.message : 'FITO could not reach the server.';

  return (
    <AuthScreen title="Can't reach FITO" testID="session-unavailable-screen">
      <EmptyState
        icon={WifiOff}
        title="You are still signed in"
        message={`${message} Check your connection, then try again. Your account is safe.`}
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
