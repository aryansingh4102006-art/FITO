import { mealSchema } from '@fito/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FoodSearchScreen, backFrom, showDiary } from '@/features/foods';
export { ErrorBoundary } from '@/features/errors';

/** /food/search?date=YYYY-MM-DD&meal=lunch: add foods to a meal (onboarded accounts only). */
export default function FoodSearchRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const meal = mealSchema.safeParse(params.meal);
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  return (
    <FoodSearchScreen
      date={date}
      meal={meal.success ? meal.data : undefined}
      onBack={() => backFrom(router)}
      onOpenFood={(ref) =>
        router.push({ pathname: '/food/item', params: { source: ref.source, id: ref.id } })
      }
      onCreateFood={(name) =>
        router.push({ pathname: '/food/custom', params: name ? { name } : {} })
      }
      onLogged={() => showDiary(router)}
    />
  );
}
