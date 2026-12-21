import { useRouter } from 'expo-router';
import { MeasurementsScreen } from '@/features/progress';
export { ErrorBoundary } from '@/features/errors';

export default function MeasurementsRoute() {
  const router = useRouter();
  return (
    <MeasurementsScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
      onLog={() => router.push('/progress/log')}
      onEdit={(id) => router.push({ pathname: '/progress/log', params: { id } })}
    />
  );
}
