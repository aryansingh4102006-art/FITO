import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { PhotoViewerScreen, photoRefFromParams } from '@/features/progress';
export { ErrorBoundary } from '@/features/errors';

export default function PhotoRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; pose: string; date: string }>();
  const photo = photoRefFromParams(params.id, params.pose, params.date);
  if (!photo) return <Redirect href="/progress/photos" />;
  return (
    <PhotoViewerScreen
      photo={photo}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/progress/photos'))}
    />
  );
}
