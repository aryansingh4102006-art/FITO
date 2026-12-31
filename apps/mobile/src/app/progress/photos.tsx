import { useRouter } from 'expo-router';
import { PhotosScreen } from '@/features/progress';
export { ErrorBoundary } from '@/features/errors';

export default function PhotosRoute() {
  const router = useRouter();
  return (
    <PhotosScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
      onOpenPhoto={(p) =>
        router.push({
          pathname: '/progress/photo/[id]',
          params: { id: p.id, pose: p.pose, date: p.localDate },
        })
      }
      onCompare={(a, b) =>
        router.push({
          pathname: '/progress/compare',
          params: {
            a: a.id,
            aPose: a.pose,
            aDate: a.localDate,
            b: b.id,
            bPose: b.pose,
            bDate: b.localDate,
          },
        })
      }
    />
  );
}
