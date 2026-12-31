import { useRouter } from 'expo-router';
import { NutritionScreen } from '@/features/nutrition';
export { ErrorBoundary } from '@/features/errors';

export default function NutritionRoute() {
  const router = useRouter();
  return (
    <NutritionScreen
      onScanFood={() => router.push('/scan/food')}
      onAddFood={(date, meal) =>
        router.push({ pathname: '/food/search', params: meal ? { date, meal } : { date } })
      }
      onEditEntry={(entry) =>
        router.push({ pathname: '/food/entry', params: { id: entry.id, date: entry.localDate } })
      }
    />
  );
}
