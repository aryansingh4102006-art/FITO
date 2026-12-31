import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { PhotoCompareScreen, photoRefFromParams } from '@/features/progress';
export { ErrorBoundary } from '@/features/errors';

export default function CompareRoute() {
  const router = useRouter();
  const q = useLocalSearchParams<{
    a: string;
    aPose: string;
    aDate: string;
    b: string;
    bPose: string;
    bDate: string;
  }>();
  const a = photoRefFromParams(q.a, q.aPose, q.aDate);
  const b = photoRefFromParams(q.b, q.bPose, q.bDate);
  if (!a || !b) return <Redirect href="/progress/photos" />;
  return (
    <PhotoCompareScreen
      a={a}
      b={b}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress/photos'))}
    />
  );
}
