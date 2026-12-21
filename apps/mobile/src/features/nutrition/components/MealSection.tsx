import { MEAL_LABELS, sumNutrients, type FoodLogEntry, type Meal } from '@fito/shared';
import { Coffee, Cookie, Moon, Plus, Sparkles, Sun, Trash2 } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { NutrientPills } from '@/features/scan';
import { formatInteger } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { Card, Icon, PressableScale, Text, type IconComponent } from '@/ui';

const MEAL_ICONS: Record<Meal, IconComponent> = {
  breakfast: Coffee,
  lunch: Sun,
  dinner: Moon,
  snack: Cookie,
};

export interface MealSectionProps {
  meal: Meal;
  entries: FoodLogEntry[];
  onDelete: (entry: FoodLogEntry) => void;
  deletingId: string | null;
  /** Adds food to this meal. */
  onAdd?: () => void;
  /** Opens an entry to change its quantity or meal. */
  onEdit?: (entry: FoodLogEntry) => void;
}

/** "2 roti · 86 g" when logged by serving, else "150 g". */
export function entryAmount(entry: FoodLogEntry): string {
  const grams = `${formatInteger(entry.grams)} g`;
  return entry.portion && entry.portion.unit !== 'g' ? `${entry.portion.label} · ${grams}` : grams;
}

export function MealSection({
  meal,
  entries,
  onDelete,
  deletingId,
  onAdd,
  onEdit,
}: MealSectionProps) {
  const kcal = sumNutrients(entries.map((e) => e.nutrients)).kcal;
  return (
    <Card testID={`meal-${meal}`}>
      <View style={styles.header}>
        <View style={styles.mealIcon}>
          <Icon icon={MEAL_ICONS[meal]} size={18} color="primary" />
        </View>
        <Text variant="heading.sm" style={styles.flex}>
          {MEAL_LABELS[meal]}
        </Text>
        <Text variant="numeric.md" color={entries.length ? 'textPrimary' : 'textMuted'}>
          {formatInteger(kcal)}
          <Text variant="body.sm" color="textSecondary">
            {' '}
            kcal
          </Text>
        </Text>
        {onAdd ? (
          <PressableScale
            onPress={onAdd}
            accessibilityRole="button"
            accessibilityLabel={`Add food to ${MEAL_LABELS[meal]}`}
            hitSlop={6}
            style={styles.add}
            testID={`meal-${meal}-add`}
          >
            <Icon icon={Plus} size={18} color="primary" />
          </PressableScale>
        ) : null}
      </View>
      {entries.length === 0 ? (
        <Text variant="body.sm" color="textMuted" style={styles.empty}>
          Nothing logged yet
        </Text>
      ) : (
        <View style={styles.list}>
          {entries.map((entry) => (
            <View key={entry.id} style={styles.entry} testID={`entry-${entry.id}`}>
              <PressableScale
                onPress={onEdit ? () => onEdit(entry) : undefined}
                disabled={!onEdit}
                accessibilityRole={onEdit ? 'button' : undefined}
                accessibilityLabel={onEdit ? `Edit ${entry.name}` : undefined}
                style={styles.flex}
                testID={`entry-${entry.id}-edit`}
              >
                <View style={styles.nameRow}>
                  <Text variant="label.md" numberOfLines={1} style={styles.name}>
                    {entry.name}
                  </Text>
                  {entry.source === 'ai_scan' ? (
                    <Icon icon={Sparkles} size={16} color="primary" />
                  ) : null}
                </View>
                <Text variant="body.sm" color="textSecondary">
                  {entryAmount(entry)} · {formatInteger(entry.nutrients.kcal)} kcal
                </Text>
                <NutrientPills nutrients={entry.nutrients} compact />
              </PressableScale>
              <PressableScale
                onPress={() => onDelete(entry)}
                disabled={deletingId === entry.id}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${entry.name}`}
                hitSlop={8}
                style={[styles.delete, deletingId === entry.id && styles.deleting]}
                testID={`entry-${entry.id}-delete`}
              >
                <Icon icon={Trash2} size={18} color="textSecondary" />
              </PressableScale>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  mealIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { marginTop: space[3] },
  list: { marginTop: space[3], gap: space[1] },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  name: { flexShrink: 1 },
  delete: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleting: { opacity: 0.4 },
  add: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
