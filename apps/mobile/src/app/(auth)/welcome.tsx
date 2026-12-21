import { WelcomeScreen } from '@/features/auth';
import { useSession } from '@/lib/auth/useSession';

export default function WelcomeRoute() {
  const state = useSession();
  return <WelcomeScreen notice={state.status === 'signedOut' ? state.notice : undefined} />;
}
