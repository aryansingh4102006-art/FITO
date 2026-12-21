import { useLocalSearchParams, useRouter } from 'expo-router';
import { LogBodyScreen } from '@/features/progress';
export { ErrorBoundary } from '@/features/errors';

export default function LogBodyRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <LogBodyScreen
      entryId={id || undefined}
      onClose={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
    />
  );
}
