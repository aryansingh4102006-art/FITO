import { useRouter } from 'expo-router';
import { AchievementsScreen } from '@/features/progress';

export default function AchievementsRoute() {
  const router = useRouter();
  return (
    <AchievementsScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
      onOpenExercise={(id) => router.push({ pathname: '/training/exercise/[id]', params: { id } })}
    />
  );
}
