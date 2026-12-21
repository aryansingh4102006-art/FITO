import type { Meal } from '@fito/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Coffee, Cookie, Moon, Pencil, Plus, Sun, Trash2, Utensils } from 'lucide-react-native';
import { ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { colors, gradients, layout, radius, space } from '@/theme';
import { Button, Card, EmptyState, Icon, IconButton, Text, type IconComponent } from '@/ui';
import type { MealCard } from '../home-model';

const MEAL_ICONS: Record<Meal, IconComponent> = {
  breakfast: Coffee,
  lunch: Sun,
  dinner: Moon,
  snack: Cookie,
};

const PEEK = space[10];

/** One meal fills the width; with more, each card leaves the next one peeking in to scroll to. */
export function mealCardWidth(screenWidth: number, count: number): number {
  const full = screenWidth - 2 * layout.screenPaddingX;
  return count > 1 ? full - PEEK : full;
}

export interface TodayMealsProps {
  meals: MealCard[];
  onEdit?: (meal: MealCard) => void;
  onDelete?: (meal: MealCard) => void;
  /** The meal being deleted, if any. */
  deleting?: Meal | null;
  onLogFood: () => void;
}

/** Today's logged meals as horizontal cards, or an empty state that leads to logging food. */
export function TodayMeals({ meals, onEdit, onDelete, deleting, onLogFood }: TodayMealsProps) {
  const { width } = useWindowDimensions();

  if (meals.length === 0)
    return (
      <Card testID="meals-empty" padding={space[4]}>
        <EmptyState
          icon={Utensils}
          title="No meals logged yet"
          message="Log food or scan a meal, and today's meals show up here."
          action={
            <Button label="Log food" variant="secondary" leftIcon={Plus} onPress={onLogFood} />
          }
        />
      </Card>
    );

  const cardWidth = mealCardWidth(width, meals.length);
  const cards = meals.map((m) => (
    <MealCardView
      key={m.meal}
      meal={m}
      width={cardWidth}
      onEdit={onEdit}
      onDelete={onDelete}
      deleting={deleting === m.meal}
      busy={!!deleting}
    />
  ));

  if (meals.length === 1) return <View testID="meals-list">{cards}</View>;
  return (
    <ScrollView
      horizontal
      testID="meals-list"
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToInterval={cardWidth + space[3]}
      snapToAlignment="start"
      style={styles.bleed}
      contentContainerStyle={styles.scroller}
    >
      {cards}
    </ScrollView>
  );
}

function MealCardView({
  meal,
  width,
  onEdit,
  onDelete,
  deleting,
  busy,
}: {
  meal: MealCard;
  width: number;
  onEdit?: (meal: MealCard) => void;
  onDelete?: (meal: MealCard) => void;
  deleting: boolean;
  busy: boolean;
}) {
  const id = `home-meal-${meal.meal}`;
  return (
    <View style={[styles.card, { width }]} testID={id}>
      <LinearGradient
        colors={gradients.heroCard}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.thumb}
      >
        {/* FITO keeps no food photos, so the thumbnail is the meal's icon. */}
        <Icon icon={MEAL_ICONS[meal.meal]} size={28} color="primary" />
      </LinearGradient>
      <View
        style={styles.text}
        accessible
        accessibilityLabel={`${meal.label}: ${meal.foods}. ${formatInteger(meal.kcal)} kcal`}
      >
        <Text variant="heading.sm" numberOfLines={1}>
          {meal.label}
        </Text>
        <Text variant="body.sm" color="textSecondary" numberOfLines={2}>
          {meal.foods}
        </Text>
        <Text variant="numeric.md" color="primary" testID={`${id}-kcal`}>
          {`${formatInteger(meal.kcal)} kcal`}
        </Text>
      </View>
      <View style={[styles.actions, width >= 340 && styles.actionsRow]}>
        {onEdit ? (
          <IconButton
            icon={Pencil}
            label={`Edit ${meal.label}`}
            onPress={() => onEdit(meal)}
            disabled={busy}
            testID={`${id}-edit`}
          />
        ) : null}
        {onDelete ? (
          deleting ? (
            <View style={styles.spinner} testID={`${id}-deleting`}>
              <ActivityIndicator color={colors.primary} accessibilityLabel="Deleting" />
            </View>
          ) : (
            <IconButton
              icon={Trash2}
              label={`Delete ${meal.label}`}
              onPress={() => onDelete(meal)}
              disabled={busy}
              testID={`${id}-delete`}
            />
          )
        ) : null}
      </View>
    </View>
  );
}

const THUMB = 72;

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -layout.screenPaddingX },
  scroller: { paddingHorizontal: layout.screenPaddingX, gap: space[3] },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[3],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  actions: { gap: space[2] },
  /** Side by side when the card is wide enough, stacked on narrow phones. */
  actionsRow: { flexDirection: 'row' },
  spinner: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
