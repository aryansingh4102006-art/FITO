/**
 * Add food: search the bundled catalogue and the user's own foods (instant, offline), filter by
 * category, and pick foods for one meal. Recent, frequent and favourite foods are one tap away.
 * Picked foods collect in the basket and are logged together; the server computes the nutrients.
 */
import {
  addLocalDays,
  createFoodIndex,
  FOOD_CATEGORIES,
  FOOD_CATEGORY_LABELS,
  MEAL_LABELS,
  MEALS,
  mealForHour,
  SUGGESTED_SEARCHES,
  type FoodCategoryOrCustom,
  type FoodDay,
  type FoodRef,
  type FoodView,
  type Meal,
  type Portion,
  type RecentFood,
} from '@fito/shared';
import { Plus, RefreshCw, SearchX, Sparkles } from 'lucide-react-native';
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { StackHeader } from '@/features/training/components/StackHeader';
import { useMe } from '@/lib/account/me';
import { describeError } from '@/lib/api/errors';
import { formatShortLocalDate } from '@/lib/dates';
import {
  foodActions,
  useCustomFoods,
  useFavourites,
  useRecentFoods,
  useSearchableFoods,
  type FoodActions,
} from '@/lib/nutrition/foods';
import { mealBasket, useMealBasket, type MealBasket } from '@/lib/nutrition/meal-basket';
import { diaryToday } from '@/lib/nutrition/today';
import { colors, motion, radius, space } from '@/theme';
import {
  Button,
  Chip,
  EmptyState,
  Icon,
  IconButton,
  SegmentedControl,
  Text,
  TextField,
} from '@/ui';
import { BasketBar } from '../components/BasketBar';
import { FoodFrame } from '../components/FoodFrame';
import { FoodRow } from '../components/FoodRow';

const MEAL_OPTIONS = MEALS.map((value) => ({ value, label: MEAL_LABELS[value] }));
const CATEGORY_CHIPS: (FoodCategoryOrCustom | null)[] = [null, 'custom', ...FOOD_CATEGORIES];

export interface FoodSearchScreenProps {
  /** The diary day to log to; today when absent. */
  date?: string;
  meal?: Meal;
  onBack: () => void;
  onOpenFood: (ref: FoodRef) => void;
  onCreateFood: (name?: string) => void;
  onLogged: (day: FoodDay) => void;
  now?: () => Date;
  actions?: FoodActions;
  basket?: MealBasket;
}

export function FoodSearchScreen({
  date,
  meal,
  onBack,
  onOpenFood,
  onCreateFood,
  onLogged,
  now = () => new Date(),
  actions = foodActions,
  basket = mealBasket,
}: FoodSearchScreenProps) {
  const me = useMe();
  const reduceMotion = useReducedMotion();
  const timeZone = me.status === 'ready' ? me.me.profile?.timeZone : null;
  const today = diaryToday(timeZone, now());
  const targetDate = date ?? today;
  const picked = useMealBasket(basket);

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<FoodCategoryOrCustom | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    basket.open(targetDate, meal ?? mealForHour(now().getHours()));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens the meal once per visit
  }, [basket, targetDate, meal]);

  const custom = useCustomFoods();
  const favourites = useFavourites();
  const recents = useRecentFoods();
  const foods = useSearchableFoods(custom.state);
  const index = useMemo(() => createFoodIndex(foods), [foods]);
  const results = useMemo(
    () => index.search(deferredQuery, { category, limit: 60 }),
    [index, deferredQuery, category],
  );
  const suggestions = useMemo(() => index.suggest(deferredQuery, 6), [index, deferredQuery]);
  const browsing = deferredQuery.trim() === '' && category === null;

  const quickAdd = (food: FoodView, portion: Portion) => {
    setError(null);
    basket.add(food, portion);
  };

  const log = async () => {
    const body = basket.request();
    if (!body || body.items.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const day = await actions.logFoods(body);
      basket.clear();
      onLogged(day);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  const dayText =
    targetDate === today
      ? 'Today'
      : targetDate === addLocalDays(today, -1)
        ? 'Yesterday'
        : formatShortLocalDate(targetDate);

  return (
    <FoodFrame
      testID="food-search"
      footer={
        picked.items.length > 0 ? (
          <BasketBar
            items={picked.items}
            meal={picked.meal}
            saving={saving}
            error={error}
            onRemove={(key) => basket.remove(key)}
            onLog={() => void log()}
          />
        ) : null
      }
    >
      <StackHeader
        eyebrow={dayText}
        title="Add food"
        onBack={onBack}
        trailing={
          <IconButton
            icon={Plus}
            label="Create a custom food"
            onPress={() => onCreateFood()}
            testID="food-create"
          />
        }
      />

      <SegmentedControl
        options={MEAL_OPTIONS}
        value={picked.meal}
        onChange={(m) => basket.setMeal(m)}
        accessibilityLabel="Meal"
        testID="food-meal"
      />

      <TextField
        label="Search foods"
        value={query}
        onChangeText={setQuery}
        placeholder="Roti, dal, paneer, banana…"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        testID="food-query"
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled"
      >
        {CATEGORY_CHIPS.map((c) => (
          <Chip
            key={c ?? 'all'}
            label={c ? FOOD_CATEGORY_LABELS[c] : 'All'}
            mode="single"
            selected={category === c}
            onPress={() => setCategory(category === c ? null : c)}
            testID={`food-category-${c ?? 'all'}`}
          />
        ))}
      </ScrollView>

      {browsing ? (
        <Browse
          onSuggest={setQuery}
          recents={recents.state}
          favourites={favourites.state}
          onRetryRecents={() => void recents.reload()}
          onOpenFood={onOpenFood}
          onQuickAdd={quickAdd}
        />
      ) : (
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.duration(motion.fast)}
          style={styles.section}
        >
          {suggestions.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              keyboardShouldPersistTaps="handled"
              testID="food-suggestions"
            >
              {suggestions.map((s) => (
                <Chip
                  key={s}
                  label={s}
                  mode="single"
                  selected={false}
                  onPress={() => setQuery(s)}
                />
              ))}
            </ScrollView>
          ) : null}
          {category === 'custom' && custom.state.status === 'loading' ? (
            <LoadingRow label="Loading your foods…" />
          ) : null}
          <Text variant="label.sm" color="textMuted" testID="food-count">
            {results.length === 1 ? '1 food' : `${results.length} foods`}
          </Text>
          {results.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={query.trim() ? `No match for "${query.trim()}"` : 'No foods here yet'}
              message={
                category === 'custom'
                  ? 'Foods you create from a label appear here.'
                  : 'Try another spelling, clear the category, or add it from its label.'
              }
              action={
                <Button
                  label="Create a custom food"
                  variant="secondary"
                  leftIcon={Plus}
                  onPress={() => onCreateFood(query.trim() || undefined)}
                  testID="food-empty-create"
                />
              }
              testID="food-empty"
            />
          ) : (
            <View style={styles.list}>
              {results.map((food) => (
                <FoodRow
                  key={`${food.ref.source}:${food.ref.id}`}
                  food={food}
                  onPress={() => onOpenFood(food.ref)}
                  testID={`food-${food.ref.id}`}
                />
              ))}
            </View>
          )}
        </Animated.View>
      )}
    </FoodFrame>
  );
}

type Loadable<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string };

function Browse({
  onSuggest,
  recents,
  favourites,
  onRetryRecents,
  onOpenFood,
  onQuickAdd,
}: {
  onSuggest: (q: string) => void;
  recents: Loadable<{ recent: RecentFood[]; frequent: RecentFood[] }>;
  favourites: Loadable<{ items: FoodView[] }>;
  onRetryRecents: () => void;
  onOpenFood: (ref: FoodRef) => void;
  onQuickAdd: (food: FoodView, portion: Portion) => void;
}) {
  const recent = recents.status === 'ready' ? recents.data.recent : [];
  const frequent = recents.status === 'ready' ? recents.data.frequent : [];
  const favs = favourites.status === 'ready' ? favourites.data.items : [];
  return (
    <View style={styles.section} testID="food-browse">
      <View style={styles.section}>
        <Text variant="label.sm" color="textMuted">
          Popular searches
        </Text>
        <View style={styles.wrap}>
          {SUGGESTED_SEARCHES.map((s) => (
            <Chip
              key={s}
              label={s}
              mode="single"
              selected={false}
              onPress={() => onSuggest(s)}
              testID={`food-suggest-${s}`}
            />
          ))}
        </View>
      </View>

      {frequent.length > 0 ? (
        <Section title="Eaten often" icon testID="food-frequent">
          {frequent.map((r) => (
            <FoodRow
              key={`f-${r.food.ref.source}:${r.food.ref.id}`}
              food={r.food}
              onPress={() => onOpenFood(r.food.ref)}
              quickAdd={{
                portion: r.lastPortion,
                onPress: () => onQuickAdd(r.food, r.lastPortion),
              }}
              testID={`frequent-${r.food.ref.id}`}
            />
          ))}
        </Section>
      ) : null}

      {favs.length > 0 ? (
        <Section title="Favourites" testID="food-favourites">
          {favs.map((food) => (
            <FoodRow
              key={`fav-${food.ref.source}:${food.ref.id}`}
              food={food}
              onPress={() => onOpenFood(food.ref)}
              testID={`favourite-${food.ref.id}`}
            />
          ))}
        </Section>
      ) : null}

      {recents.status === 'loading' || recents.status === 'idle' ? (
        <LoadingRow label="Loading your recent foods…" />
      ) : recents.status === 'error' ? (
        <View style={styles.inline} testID="food-recents-error">
          <Text variant="body.sm" color="textSecondary" style={styles.flex}>
            {"Recent foods couldn't load. Search still works."}
          </Text>
          <Button
            label="Retry"
            variant="ghost"
            leftIcon={RefreshCw}
            onPress={onRetryRecents}
            testID="food-recents-retry"
          />
        </View>
      ) : recent.length > 0 ? (
        <Section title="Recent" testID="food-recent">
          {recent.map((r) => (
            <FoodRow
              key={`r-${r.food.ref.source}:${r.food.ref.id}`}
              food={r.food}
              onPress={() => onOpenFood(r.food.ref)}
              quickAdd={{
                portion: r.lastPortion,
                onPress: () => onQuickAdd(r.food, r.lastPortion),
              }}
              testID={`recent-${r.food.ref.id}`}
            />
          ))}
        </Section>
      ) : (
        <Text variant="body.sm" color="textMuted" testID="food-recents-empty">
          Foods you log appear here, ready to add again in one tap.
        </Text>
      )}
    </View>
  );
}

function Section({
  title,
  icon = false,
  children,
  testID,
}: {
  title: string;
  icon?: boolean;
  children: ReactNode;
  testID: string;
}) {
  return (
    <View style={styles.section} testID={testID}>
      <View style={styles.inline}>
        {icon ? <Icon icon={Sparkles} size={16} color="primary" /> : null}
        <Text variant="heading.sm">{title}</Text>
      </View>
      <View style={styles.list}>{children}</View>
    </View>
  );
}

function LoadingRow({ label }: { label: string }) {
  return (
    <View style={[styles.inline, styles.loading]}>
      <ActivityIndicator color={colors.primary} />
      <Text variant="body.sm" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { gap: space[2], paddingRight: space[4] },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  section: { gap: space[3] },
  list: { gap: space[2] },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1 },
  loading: { paddingVertical: space[2], borderRadius: radius.md },
});
