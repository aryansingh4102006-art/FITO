import { WelcomeScreen } from '@/features/auth';
import { useSession } from '@/lib/auth/useSession';
export { ErrorBoundary } from '@/features/errors';

export default function WelcomeRoute() {
  const state = useSession();
  return <WelcomeScreen notice={state.status === 'signedOut' ? state.notice : undefined} />;
}
