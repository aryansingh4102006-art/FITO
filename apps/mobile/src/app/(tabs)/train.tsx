import { useRouter } from 'expo-router';
import { TrainScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

export default function TrainRoute() {
  const router = useRouter();
  return (
    <TrainScreen
      onOpenSession={() => router.push('/training/session')}
      onOpenPlans={() => router.push('/training/plans')}
      onOpenExercises={() => router.push('/training/exercises')}
      onOpenExercise={(id) => router.push({ pathname: '/training/exercise/[id]', params: { id } })}
      onOpenHistory={() => router.push('/training/history')}
      onOpenWorkout={(id) => router.push({ pathname: '/training/workout/[id]', params: { id } })}
    />
  );
}
