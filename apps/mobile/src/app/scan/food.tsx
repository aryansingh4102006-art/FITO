import { useRouter } from 'expo-router';
import { FoodScanScreen } from '@/features/scan';
export { ErrorBoundary } from '@/features/errors';

/** Full-screen modal over the tabs (app/_layout.tsx guards it to onboarded accounts). */
export default function FoodScanRoute() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <FoodScanScreen
      onClose={close}
      onOpenDiary={() => {
        close();
        router.navigate('/nutrition');
      }}
    />
  );
}
