import { useLocalSearchParams, useRouter } from 'expo-router';
import { BodyScanDetailScreen } from '@/features/body-scan';
export { ErrorBoundary } from '@/features/errors';

export default function BodyScanDetailRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <BodyScanDetailScreen
      id={typeof id === 'string' ? id : ''}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress/body-scans'))}
    />
  );
}
