import { useLocalSearchParams, useRouter } from 'expo-router';
import { ExerciseDetailScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

export default function ExerciseRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/train'));
  return (
    <ExerciseDetailScreen
      exerciseId={id ?? ''}
      onBack={back}
      onOpenWorkout={(workoutId) =>
        router.push({ pathname: '/training/workout/[id]', params: { id: workoutId } })
      }
    />
  );
}
