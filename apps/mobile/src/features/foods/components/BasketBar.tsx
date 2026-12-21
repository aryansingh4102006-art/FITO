import { MEAL_LABELS, portionLabel, type Meal } from '@fito/shared';
import { Check, X } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { formatInteger } from '@/lib/format';
import { basketTotals, type BasketItem } from '@/lib/nutrition/meal-basket';
import { colors, motion, radius, space } from '@/theme';
import { Button, Icon, PressableScale, Text } from '@/ui';

export interface BasketBarProps {
  items: readonly BasketItem[];
  meal: Meal;
  saving: boolean;
  error: string | null;
  onRemove: (key: string) => void;
  onLog: () => void;
}

/** The foods picked so far, each removable, and one button that logs them all to the meal. */
export function BasketBar({ items, meal, saving, error, onRemove, onLog }: BasketBarProps) {
  const reduceMotion = useReducedMotion();
  const kcal = basketTotals(items).kcal;
  const count = items.length === 1 ? '1 food' : `${items.length} foods`;
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(motion.base)}
      style={styles.root}
      testID="basket"
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.items}
        keyboardShouldPersistTaps="handled"
      >
        {items.map((item) => (
          <View key={item.key} style={styles.item} testID={`basket-${item.key}`}>
            <Text variant="label.sm" numberOfLines={1} style={styles.itemText}>
              {item.food.name} · {portionLabel(item.food.servings, item.portion)}
            </Text>
            <PressableScale
              onPress={() => onRemove(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.food.name}`}
              hitSlop={10}
              testID={`basket-${item.key}-remove`}
            >
              <Icon icon={X} size={16} color="textSecondary" />
            </PressableScale>
          </View>
        ))}
      </ScrollView>
      {error ? (
        <Text variant="body.sm" color="danger" testID="basket-error">
          {error}
        </Text>
      ) : null}
      <Button
        label={`Log ${count} to ${MEAL_LABELS[meal]} · ${formatInteger(kcal)} kcal`}
        leftIcon={Check}
        size="lg"
        loading={saving}
        onPress={onLog}
        testID="basket-log"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[2] },
  items: { gap: space[2], paddingRight: space[4] },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    maxWidth: 240,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.full,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  itemText: { flexShrink: 1 },
});
