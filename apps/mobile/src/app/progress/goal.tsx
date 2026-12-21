import { useRouter } from 'expo-router';
import { GoalScreen } from '@/features/progress';
export { ErrorBoundary } from '@/features/errors';

export default function GoalRoute() {
  const router = useRouter();
  return (
    <GoalScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
      onLogWeight={() => router.push('/progress/log')}
    />
  );
}
