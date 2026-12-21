import { useRouter } from 'expo-router';
import { StrengthScreen } from '@/features/progress';

export default function StrengthRoute() {
  const router = useRouter();
  return (
    <StrengthScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
      onOpenExercise={(id) => router.push({ pathname: '/training/exercise/[id]', params: { id } })}
    />
  );
}
