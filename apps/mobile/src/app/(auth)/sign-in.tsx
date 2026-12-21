import { SignInScreen } from '@/features/auth';
import { useSession } from '@/lib/auth/useSession';
export { ErrorBoundary } from '@/features/errors';

export default function SignInRoute() {
  const state = useSession();
  return <SignInScreen notice={state.status === 'signedOut' ? state.notice : undefined} />;
}
