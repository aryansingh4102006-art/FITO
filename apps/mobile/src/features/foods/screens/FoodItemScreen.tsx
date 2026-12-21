/**
 * Route-level wrappers around FoodDetailScreen: one opens a food by reference (catalogue or the
 * user's own), the other opens a diary entry for editing. Both resolve the food on the device.
 */
import {
  catalogueFoodView,
  customFoodView,
  findCatalogueFood,
  MEALS,
  roundNutrients,
  type FoodDay,
  type FoodLogEntry,
  type FoodRef,
  type FoodView,
} from '@fito/shared';
import { SearchX } from 'lucide-react-native';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StackHeader } from '@/features/training/components/StackHeader';
import { diaryStore, useFoodDay } from '@/lib/nutrition/diary';
import { useCustomFoods } from '@/lib/nutrition/foods';
import { colors, space } from '@/theme';
import { Button, EmptyState, Screen } from '@/ui';
import { FoodDetailScreen } from './FoodDetailScreen';

type Resolved = { status: 'loading' } | { status: 'missing' } | { status: 'ready'; food: FoodView };

function useFoodView(ref: FoodRef | null): Resolved {
  const custom = useCustomFoods(ref?.source === 'custom');
  if (!ref) return { status: 'missing' };
  if (ref.source === 'catalog') {
    const food = findCatalogueFood(ref.id);
    return food ? { status: 'ready', food: catalogueFoodView(food) } : { status: 'missing' };
  }
  if (custom.state.status === 'ready') {
    const food = custom.state.data.items.find((f) => f.id === ref.id);
    return food ? { status: 'ready', food: customFoodView(food) } : { status: 'missing' };
  }
  return custom.state.status === 'error' ? { status: 'missing' } : { status: 'loading' };
}

function Waiting({
  onBack,
  missing,
  title,
}: {
  onBack: () => void;
  missing: boolean;
  title: string;
}) {
  return (
    <Screen testID={missing ? 'food-missing' : 'food-loading'}>
      <StackHeader title={title} onBack={onBack} />
      {missing ? (
        <EmptyState
          icon={SearchX}
          title="This food is no longer available"
          message="It may have been deleted. Search for it again or create it."
          action={<Button label="Back" variant="secondary" onPress={onBack} />}
        />
      ) : (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      )}
    </Screen>
  );
}

export interface FoodItemScreenProps {
  food: FoodRef | null;
  onBack: () => void;
  onLogged: (day: FoodDay) => void;
  onAddAnother: () => void;
  onEditFood: (id: string) => void;
}

/** A food picked from search, ready to log. */
export function FoodItemScreen({ food: ref, ...rest }: FoodItemScreenProps) {
  const resolved = useFoodView(ref);
  if (resolved.status !== 'ready') {
    return <Waiting onBack={rest.onBack} missing={resolved.status === 'missing'} title="Food" />;
  }
  return <FoodDetailScreen key={resolved.food.ref.id} food={resolved.food} mode="add" {...rest} />;
}

/**
 * The values of an entry whose food is gone (or an AI scan entry, which never had one): what was
 * logged, per 100 g, editable in grams only.
 */
export function entryFoodView(entry: FoodLogEntry): FoodView {
  const f = entry.grams > 0 ? 100 / entry.grams : 0;
  const n = entry.nutrients;
  return {
    ref: entry.food ?? { source: 'catalog', id: '' },
    name: entry.name,
    category: 'custom',
    brand: null,
    per100g: roundNutrients({
      kcal: n.kcal * f,
      proteinG: n.proteinG * f,
      carbsG: n.carbsG * f,
      fatG: n.fatG * f,
      fiberG: n.fiberG * f,
    }),
    fiberReported: true,
    servings: [],
    approximate:
      entry.source === 'ai_scan' ? 'An AI estimate from your photo. Adjust it in grams.' : null,
    sourceLabel: entry.source === 'ai_scan' ? 'AI food scan' : 'As logged in your diary',
    aliases: [],
  };
}

export interface EntryEditScreenProps {
  entryId: string;
  date: string;
  onBack: () => void;
  onDone: (day: FoodDay) => void;
}

/** Change a diary entry's quantity or meal, or remove it. */
export function EntryEditScreen({ entryId, date, onBack, onDone }: EntryEditScreenProps) {
  const day = useFoodDay(date);
  useEffect(() => {
    if (day.status === 'idle') void diaryStore.load(date);
  }, [day.status, date]);
  const entry =
    day.status === 'ready'
      ? MEALS.flatMap((m) => day.day.meals[m]).find((e) => e.id === entryId)
      : undefined;
  const resolved = useFoodView(entry?.food ?? null);

  if (day.status !== 'ready' || (entry?.food && resolved.status === 'loading')) {
    return <Waiting onBack={onBack} missing={day.status === 'error'} title="Edit entry" />;
  }
  if (!entry) return <Waiting onBack={onBack} missing title="Edit entry" />;
  const food = resolved.status === 'ready' ? resolved.food : entryFoodView(entry);
  return (
    <FoodDetailScreen
      key={entry.id}
      food={food}
      mode="edit"
      entry={entry}
      favouritable={resolved.status === 'ready'}
      onBack={onBack}
      onLogged={onDone}
      onAddAnother={onBack}
    />
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: space[10], alignItems: 'center' },
});
