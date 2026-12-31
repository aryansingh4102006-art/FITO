/**
 * One food: its nutrition for the chosen quantity (recalculated as the quantity changes), the
 * values per 100 g with their source, and logging. In "add" mode it logs to the meal being built
 * (with anything already picked) or adds it to the basket; in "edit" mode it changes a diary
 * entry's quantity or meal, or removes it. The totals here are a preview: the server computes
 * what is saved, from the same per-100 g values.
 */
import {
  defaultPortion,
  FOOD_CATEGORY_LABELS,
  MEAL_LABELS,
  MEALS,
  PORTION_REASON_MESSAGES,
  portionNutrients,
  resolvePortion,
  sameFoodRef,
  type FoodDay,
  type FoodLogEntry,
  type FoodView,
  type Meal,
  type Portion,
} from '@fito/shared';
import { Check, Heart, Info, ListPlus, Pencil, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { LABEL_WIDTH, MIN_LABEL_SCALE, minLabelBox, NutrientPills } from '@/features/scan';
import { StackHeader } from '@/features/training/components/StackHeader';
import { describeError } from '@/lib/api/errors';
import { formatInteger } from '@/lib/format';
import { diaryStore } from '@/lib/nutrition/diary';
import { foodActions, useFavourites, type FoodActions } from '@/lib/nutrition/foods';
import { mealBasket, useMealBasket, type MealBasket } from '@/lib/nutrition/meal-basket';
import { colors, motion, radius, space } from '@/theme';
import { Button, Card, Icon, IconButton, SegmentedControl, Text, useConfirm } from '@/ui';
import { FoodFrame } from '../components/FoodFrame';
import {
  QuantitySelector,
  quantityFrom,
  quantityPortion,
  type Quantity,
} from '../components/QuantitySelector';

const MEAL_OPTIONS = MEALS.map((value) => ({ value, label: MEAL_LABELS[value] }));

const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

/** The portion an entry was logged with, when it still fits the food; else its grams. */
function entryPortion(food: FoodView, entry: FoodLogEntry): Portion {
  const p = entry.portion;
  if (p && (p.unit === 'g' || food.servings.some((s) => s.id === p.unit))) {
    return { unit: p.unit, amount: p.amount };
  }
  return { unit: 'g', amount: Math.max(1, Math.round(entry.grams)) };
}

export interface FoodDetailScreenProps {
  food: FoodView;
  mode: 'add' | 'edit';
  /** Edit mode: the diary entry being changed. */
  entry?: FoodLogEntry;
  onBack: () => void;
  /** After logging, saving an edit or removing the entry: the updated day. */
  onLogged: (day: FoodDay) => void;
  /** Add mode: the food went into the basket; back to search for the next one. */
  onAddAnother: () => void;
  onEditFood?: (id: string) => void;
  /** False for an AI scan entry, which has no food to favourite. */
  favouritable?: boolean;
  actions?: FoodActions;
  basket?: MealBasket;
}

export function FoodDetailScreen({
  food,
  mode,
  entry,
  onBack,
  onLogged,
  onAddAnother,
  onEditFood,
  favouritable = true,
  actions = foodActions,
  basket = mealBasket,
}: FoodDetailScreenProps) {
  const reduceMotion = useReducedMotion();
  const picked = useMealBasket(basket);
  const initialPortion = entry ? entryPortion(food, entry) : defaultPortion(food);
  const [quantity, setQuantity] = useState<Quantity>(() => quantityFrom(initialPortion));
  const [entryMeal, setEntryMeal] = useState<Meal>(entry?.meal ?? picked.meal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const favourites = useFavourites(favouritable);
  const [favPending, setFavPending] = useState(false);
  const { confirm, dialog } = useConfirm();

  const meal = mode === 'edit' ? entryMeal : picked.meal;
  const portion = quantityPortion(quantity);
  const resolved = portion ? resolvePortion(food.servings, portion) : null;
  const preview = portion ? portionNutrients(food, portion) : null;
  const quantityError = !portion
    ? quantity.unit === 'g' && quantity.text !== ''
      ? 'Enter whole grams from 1 to 2000.'
      : undefined
    : resolved && !resolved.ok
      ? PORTION_REASON_MESSAGES[resolved.reason]
      : undefined;
  const canSave = !!preview && !saving;

  const isFavourite =
    favourites.state.status === 'ready' &&
    favourites.state.data.items.some((f) => sameFoodRef(f.ref, food.ref));

  const enter = (i: number) =>
    reduceMotion ? undefined : FadeInDown.duration(motion.slow).delay(40 * i);

  const toggleFavourite = async () => {
    setFavPending(true);
    try {
      await actions.setFavourite(food.ref, !isFavourite);
    } catch (e) {
      Alert.alert("Couldn't update favourites", describeError(e));
    } finally {
      setFavPending(false);
    }
  };

  const run = async (task: () => Promise<FoodDay>) => {
    setSaving(true);
    setError(null);
    try {
      onLogged(await task());
    } catch (e) {
      setError(describeError(e));
      setSaving(false);
    }
  };

  const logNow = () => {
    if (!portion) return;
    const body = basket.request({ food, portion });
    if (!body) return;
    void run(async () => {
      const day = await actions.logFoods(body);
      basket.clear();
      return day;
    });
  };

  const addAnother = () => {
    if (!portion) return;
    basket.add(food, portion);
    onAddAnother();
  };

  const saveEdit = () => {
    if (!entry || !portion) return;
    const portionChanged =
      portion.unit !== initialPortion.unit || portion.amount !== initialPortion.amount;
    const mealChanged = entryMeal !== entry.meal;
    if (!portionChanged && !mealChanged) return onBack();
    void run(() =>
      actions.updateEntry(entry.id, {
        ...(portionChanged ? { portion } : {}),
        ...(mealChanged ? { meal: entryMeal } : {}),
      }),
    );
  };

  const removeEntry = () => {
    if (!entry) return;
    void confirm({
      title: `Remove ${entry.name}?`,
      message: 'It will be deleted from this day.',
      confirmLabel: 'Remove',
      testID: 'entry-remove-dialog',
    }).then((confirmed) => {
      if (confirmed)
        void run(async () => actions.diaryChanged(await diaryStore.deleteEntry(entry.id)));
    });
  };

  const others = picked.items.length;
  const kcal = preview ? formatInteger(preview.nutrients.kcal) : '–';
  const footer =
    mode === 'add' ? (
      <>
        {error ? (
          <Text variant="body.sm" color="danger" testID="food-save-error">
            {error}
          </Text>
        ) : null}
        <Button
          label={
            others > 0
              ? `Log ${others + 1} foods to ${MEAL_LABELS[meal]}`
              : `Log to ${MEAL_LABELS[meal]} · ${kcal} kcal`
          }
          leftIcon={Check}
          size="lg"
          loading={saving}
          disabled={!canSave}
          onPress={logNow}
          testID="food-log"
        />
        <Button
          label="Add and pick another food"
          variant="ghost"
          leftIcon={ListPlus}
          disabled={!preview || saving}
          onPress={addAnother}
          testID="food-add-another"
        />
      </>
    ) : (
      <>
        {error ? (
          <Text variant="body.sm" color="danger" testID="food-save-error">
            {error}
          </Text>
        ) : null}
        <Button
          label={`Save · ${kcal} kcal`}
          leftIcon={Check}
          size="lg"
          loading={saving}
          disabled={!canSave}
          onPress={saveEdit}
          testID="entry-save"
        />
        <Button
          label="Remove from diary"
          variant="ghost"
          leftIcon={Trash2}
          disabled={saving}
          onPress={removeEntry}
          testID="entry-remove"
        />
      </>
    );

  return (
    <FoodFrame testID="food-detail" keyboard footer={footer}>
      <StackHeader
        eyebrow={FOOD_CATEGORY_LABELS[food.category]}
        title={food.name}
        onBack={onBack}
        trailing={
          favouritable ? (
            <IconButton
              icon={Heart}
              label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
              variant={isFavourite ? 'primary' : 'default'}
              disabled={favPending || favourites.state.status !== 'ready'}
              onPress={() => void toggleFavourite()}
              testID="food-favourite"
            />
          ) : null
        }
      />

      <Animated.View entering={enter(0)}>
        <Card variant="hero" testID="food-totals">
          <Text variant="label.sm" color="primary">
            {preview ? `${preview.label} · ${oneDecimal(preview.grams)} g` : 'Pick a quantity'}
          </Text>
          <View style={styles.kcalRow}>
            <Text variant="display.xl" testID="food-kcal">
              {kcal}
            </Text>
            <Text variant="label.md" color="textSecondary">
              kcal{food.approximate ? ' · approx.' : ''}
            </Text>
          </View>
          <NutrientPills
            nutrients={
              preview?.nutrients ?? { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 }
            }
            testID="food-macros"
          />
          {food.fiberReported ? null : (
            <Text variant="body.sm" color="textMuted" style={styles.top}>
              Fibre is not reported for this food, so it shows as 0.
            </Text>
          )}
        </Card>
      </Animated.View>

      <Animated.View entering={enter(1)} style={styles.section}>
        <Text variant="heading.sm">How much</Text>
        <QuantitySelector
          servings={food.servings}
          value={quantity}
          onChange={setQuantity}
          error={quantityError}
        />
      </Animated.View>

      <Animated.View entering={enter(2)} style={styles.section}>
        <Text variant="heading.sm">{mode === 'edit' ? 'Meal' : 'Log to'}</Text>
        <SegmentedControl
          options={MEAL_OPTIONS}
          value={meal}
          onChange={(m) => (mode === 'edit' ? setEntryMeal(m) : basket.setMeal(m))}
          accessibilityLabel="Meal"
          testID="food-detail-meal"
        />
      </Animated.View>

      {food.approximate ? (
        <View style={styles.note} testID="food-approximate">
          <Icon icon={Info} size={18} color="warning" />
          <Text variant="body.sm" color="textSecondary" style={styles.flex}>
            Approximate. {food.approximate}
          </Text>
        </View>
      ) : null}

      <Card testID="food-per100">
        <View style={styles.section}>
          <Text variant="label.sm" color="textMuted">
            Per 100 g
          </Text>
          <Per100Row per100g={food.per100g} fiberReported={food.fiberReported} />
          <Text variant="body.sm" color="textMuted" testID="food-source">
            Source: {food.sourceLabel}
          </Text>
        </View>
      </Card>

      {food.ref.source === 'custom' && onEditFood && mode === 'add' ? (
        <Button
          label="Edit this food"
          variant="secondary"
          leftIcon={Pencil}
          onPress={() => onEditFood(food.ref.id)}
          testID="food-edit"
        />
      ) : null}
      {dialog}
    </FoodFrame>
  );
}

/**
 * The five per-100 g values in equal columns. They sit in a group of three and a group of two,
 * so when five do not fit on one line the row wraps 3 + 2 rather than splitting a label.
 */
export function Per100Row({ per100g, fiberReported }: Pick<FoodView, 'per100g' | 'fiberReported'>) {
  const { fontScale } = useWindowDimensions();
  const column = minLabelBox(LABEL_WIDTH.per100, fontScale);
  // Flex bases equal to each group's inner gaps, grown 3 : 2, make all five columns exactly a
  // fifth of the row less the gaps when they share one line.
  const group = (n: number) => ({
    flexBasis: space[2] * (n - 1),
    flexGrow: n,
    minWidth: column * n + space[2] * (n - 1),
  });
  return (
    <View style={styles.perRow}>
      <View style={[styles.perGroup, group(3)]} testID="food-per100-group-0">
        <Per label="Calories" value={formatInteger(per100g.kcal)} unit="kcal" />
        <Per label="Protein" value={oneDecimal(per100g.proteinG)} unit="g" />
        <Per label="Carbs" value={oneDecimal(per100g.carbsG)} unit="g" />
      </View>
      <View style={[styles.perGroup, group(2)]} testID="food-per100-group-1">
        <Per label="Fat" value={oneDecimal(per100g.fatG)} unit="g" />
        <Per
          label="Fibre"
          value={fiberReported ? oneDecimal(per100g.fiberG) : '–'}
          unit={fiberReported ? 'g' : ''}
        />
      </View>
    </View>
  );
}

function Per({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.per} accessible accessibilityLabel={`${label} ${value} ${unit}`}>
      <Text
        variant="numeric.md"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={MIN_LABEL_SCALE}
      >
        {value}
        <Text variant="body.sm" color="textSecondary">
          {unit ? ` ${unit}` : ''}
        </Text>
      </Text>
      <Text
        variant="label.sm"
        color="textSecondary"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={MIN_LABEL_SCALE}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  kcalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space[2],
    marginVertical: space[2],
  },
  section: { gap: space[3] },
  top: { marginTop: space[2] },
  note: {
    flexDirection: 'row',
    gap: space[3],
    padding: space[4],
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  flex: { flex: 1 },
  perRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  perGroup: { flexDirection: 'row', gap: space[2] },
  per: { alignItems: 'center', gap: 2, flex: 1 },
});
