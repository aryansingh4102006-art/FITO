import { useRouter } from 'expo-router';
import { HistoryScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

export default function HistoryRoute() {
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/train'));
  return (
    <HistoryScreen
      onBack={back}
      onOpenWorkout={(id) => router.push({ pathname: '/training/workout/[id]', params: { id } })}
    />
  );
}
