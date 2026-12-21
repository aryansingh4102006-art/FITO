import { useLocalSearchParams, useRouter } from 'expo-router';
import { WorkoutDetailScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

export default function WorkoutRoute() {
  const router = useRouter();
  const { id, celebrate } = useLocalSearchParams<{ id: string; celebrate?: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/train'));
  return (
    <WorkoutDetailScreen
      workoutId={id ?? ''}
      celebrate={celebrate === '1'}
      onBack={back}
      onDeleted={back}
      onOpenExercise={(exerciseId) =>
        router.push({ pathname: '/training/exercise/[id]', params: { id: exerciseId } })
      }
    />
  );
}
