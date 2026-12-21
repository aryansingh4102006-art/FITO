import { useRouter } from 'expo-router';
import { WorkoutSessionScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

/** The live workout, a full-screen modal over the tabs. Leaving it keeps the workout running. */
export default function SessionRoute() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/train'));
  return (
    <WorkoutSessionScreen
      onClose={close}
      onFinished={(id) =>
        router.replace({ pathname: '/training/workout/[id]', params: { id, celebrate: '1' } })
      }
    />
  );
}
