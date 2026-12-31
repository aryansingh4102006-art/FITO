import { useLocalSearchParams, useRouter } from 'expo-router';
import { CustomFoodScreen, backFrom } from '@/features/foods';
export { ErrorBoundary } from '@/features/errors';

/** /food/custom creates a food (optionally ?name=); /food/custom?id=<id> edits one. */
export default function CustomFoodRoute() {
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  return (
    <CustomFoodScreen
      foodId={id ?? null}
      initialName={name}
      onBack={() => backFrom(router)}
      onSaved={(food) =>
        id
          ? backFrom(router)
          : router.replace({
              pathname: '/food/item',
              params: { source: 'custom', id: food.id },
            })
      }
      onDeleted={() => {
        // The food's own screen is gone too: back to search.
        if (router.canDismiss()) router.dismissTo('/food/search');
        else backFrom(router);
      }}
    />
  );
}
