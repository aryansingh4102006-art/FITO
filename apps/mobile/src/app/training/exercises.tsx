import { useRouter } from 'expo-router';
import { ExerciseLibraryScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

export default function ExercisesRoute() {
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/train'));
  return (
    <ExerciseLibraryScreen
      onBack={back}
      onOpenExercise={(id) => router.push({ pathname: '/training/exercise/[id]', params: { id } })}
    />
  );
}
