import { SignInScreen } from '@/features/auth';
import { useSession } from '@/lib/auth/useSession';

export default function SignInRoute() {
  const state = useSession();
  return <SignInScreen notice={state.status === 'signedOut' ? state.notice : undefined} />;
}
