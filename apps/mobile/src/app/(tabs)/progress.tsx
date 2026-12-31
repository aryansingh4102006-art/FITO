import { useRouter } from 'expo-router';
import { ProgressScreen } from '@/features/progress';
export { ErrorBoundary } from '@/features/errors';

export default function ProgressTab() {
  const router = useRouter();
  return (
    <ProgressScreen
      onLogBody={() => router.push('/progress/log')}
      onOpenMeasurements={() => router.push('/progress/measurements')}
      onOpenGoal={() => router.push('/progress/goal')}
      onOpenAchievements={() => router.push('/progress/achievements')}
      onOpenStrength={() => router.push('/progress/strength')}
      onOpenExercise={(id) => router.push({ pathname: '/training/exercise/[id]', params: { id } })}
      onOpenPhotos={() => router.push('/progress/photos')}
      onOpenPhoto={(p) =>
        router.push({
          pathname: '/progress/photo/[id]',
          params: { id: p.id, pose: p.pose, date: p.localDate },
        })
      }
      onNewBodyScan={() => router.push('/scan/body')}
      onOpenBodyScans={() => router.push('/progress/body-scans')}
      onOpenBodyScan={(scan) =>
        router.push({ pathname: '/progress/body-scan/[id]', params: { id: scan.id } })
      }
      onOpenTrain={() => router.push('/train')}
      onOpenNutrition={() => router.push('/nutrition')}
    />
  );
}
