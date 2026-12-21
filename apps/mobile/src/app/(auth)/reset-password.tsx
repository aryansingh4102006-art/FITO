import { useLocalSearchParams } from 'expo-router';
import { ResetPasswordScreen } from '@/features/auth';
export { ErrorBoundary } from '@/features/errors';

export default function ResetPasswordRoute() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  return <ResetPasswordScreen email={typeof email === 'string' ? email : ''} />;
}
