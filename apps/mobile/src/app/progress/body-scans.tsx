import { useRouter } from 'expo-router';
import { BodyScanHistoryScreen } from '@/features/body-scan';
export { ErrorBoundary } from '@/features/errors';

export default function BodyScansRoute() {
  const router = useRouter();
  return (
    <BodyScanHistoryScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
      onOpenScan={(scan) =>
        router.push({ pathname: '/progress/body-scan/[id]', params: { id: scan.id } })
      }
      onNewScan={() => router.push('/scan/body')}
    />
  );
}
