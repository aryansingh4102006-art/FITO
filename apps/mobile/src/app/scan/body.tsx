import { useRouter } from 'expo-router';
import { BodyScanScreen } from '@/features/body-scan';
export { ErrorBoundary } from '@/features/errors';

/** Full-screen modal (app/_layout.tsx guards it to onboarded accounts, never preview). */
export default function BodyScanRoute() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/progress'));
  return (
    <BodyScanScreen
      onClose={close}
      onOpenHistory={() => {
        close();
        router.push('/progress/body-scans');
      }}
    />
  );
}
