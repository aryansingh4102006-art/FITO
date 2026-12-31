import { foodRefSchema } from '@fito/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FoodItemScreen, backFrom, showDiary } from '@/features/foods';
export { ErrorBoundary } from '@/features/errors';

/** /food/item?source=catalog&id=roti: one food, ready to log to the meal being built. */
export default function FoodItemRoute() {
  const router = useRouter();
  const { source, id } = useLocalSearchParams<{ source?: string; id?: string }>();
  const ref = foodRefSchema.safeParse({ source, id });
  return (
    <FoodItemScreen
      food={ref.success ? ref.data : null}
      onBack={() => backFrom(router)}
      onAddAnother={() => backFrom(router)}
      onLogged={() => showDiary(router)}
      onEditFood={(foodId) => router.push({ pathname: '/food/custom', params: { id: foodId } })}
    />
  );
}
