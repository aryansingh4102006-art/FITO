import {
  defaultPortion,
  portionNutrients,
  type FoodCategoryOrCustom,
  type FoodView,
  type Portion,
} from '@fito/shared';
import {
  Bean,
  Candy,
  Carrot,
  ChefHat,
  ChevronRight,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Droplet,
  Dumbbell,
  Egg,
  Milk,
  Nut,
  Plus,
  Apple,
  Wheat,
} from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { Icon, PressableScale, Text, type IconComponent } from '@/ui';

export const CATEGORY_ICONS: Record<FoodCategoryOrCustom, IconComponent> = {
  indian_meals: CookingPot,
  rice_grains: Wheat,
  breads: Croissant,
  dal_legumes: Bean,
  fruits: Apple,
  vegetables: Carrot,
  dairy: Milk,
  eggs_nonveg: Egg,
  snacks: Cookie,
  nuts_seeds: Nut,
  sweets: Candy,
  beverages: CupSoda,
  fats_oils: Droplet,
  protein: Dumbbell,
  custom: ChefHat,
};

/** "1 roti · 129 kcal" for a portion, or the food's default serving. */
export function portionSummary(food: FoodView, portion: Portion = defaultPortion(food)): string {
  const n = portionNutrients(food, portion);
  if (!n) return `${formatInteger(food.per100g.kcal)} kcal per 100 g`;
  return `${n.label} · ${formatInteger(n.nutrients.kcal)} kcal`;
}

export interface FoodRowProps {
  food: FoodView;
  onPress: () => void;
  /** One-tap add with this portion (recent and frequent foods). */
  quickAdd?: { portion: Portion; onPress: () => void };
  /** Shown instead of the default serving, e.g. the last portion logged. */
  portion?: Portion;
  testID?: string;
}

/** One food in search results and lists. */
export function FoodRow({ food, onPress, quickAdd, portion, testID }: FoodRowProps) {
  const summary = portionSummary(food, quickAdd?.portion ?? portion);
  return (
    <View style={styles.row}>
      <PressableScale
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${food.name}, ${summary}${food.approximate ? ', approximate' : ''}`}
        style={styles.main}
        testID={testID}
      >
        <View style={styles.tile}>
          <Icon icon={CATEGORY_ICONS[food.category]} size={20} color="primary" />
        </View>
        <View style={styles.flex}>
          <Text variant="label.md" numberOfLines={1}>
            {food.name}
          </Text>
          <Text variant="body.sm" color="textSecondary" numberOfLines={1}>
            {food.approximate ? '≈ ' : ''}
            {summary}
            {food.brand ? ` · ${food.brand}` : ''}
          </Text>
        </View>
        {quickAdd ? null : <Icon icon={ChevronRight} size={20} color="textMuted" />}
      </PressableScale>
      {quickAdd ? (
        <PressableScale
          onPress={quickAdd.onPress}
          accessibilityRole="button"
          accessibilityLabel={`Add ${food.name}, ${summary}`}
          hitSlop={6}
          style={styles.add}
          testID={testID ? `${testID}-add` : undefined}
        >
          <Icon icon={Plus} size={20} color="onPrimary" strokeWidth={2.5} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingRight: space[2],
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[3],
    minHeight: 64,
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTint,
  },
  flex: { flex: 1, gap: 2 },
  add: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
