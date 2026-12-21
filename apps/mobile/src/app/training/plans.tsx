import { useRouter } from 'expo-router';
import { PlansScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

export default function PlansRoute() {
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/train'));
  return (
    <PlansScreen
      onBack={back}
      onOpenPlan={(id) => router.push({ pathname: '/training/plan/[id]', params: { id } })}
      onNewPlan={(split) =>
        router.push({ pathname: '/training/plan/[id]', params: { id: 'new', split } })
      }
    />
  );
}
