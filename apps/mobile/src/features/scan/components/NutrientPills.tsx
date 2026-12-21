import type { Nutrients } from '@fito/shared';
import { StyleSheet, View } from 'react-native';
import { colors, dataColors, radius, space } from '@/theme';
import { Text } from '@/ui';

const formatG = (g: number) => (g >= 10 ? String(Math.round(g)) : String(Math.round(g * 10) / 10));

const MACROS = [
  { key: 'proteinG', label: 'Protein', color: dataColors.protein },
  { key: 'carbsG', label: 'Carbs', color: dataColors.carbs },
  { key: 'fatG', label: 'Fat', color: dataColors.fat },
  { key: 'fiberG', label: 'Fibre', color: colors.textSecondary },
] as const;

export interface NutrientPillsProps {
  nutrients: Nutrients;
  /** Compact: one line of small text for list rows. */
  compact?: boolean;
  testID?: string;
}

/** Protein, carbs, fat and fibre in grams, each with its data colour and a text label. */
export function NutrientPills({ nutrients, compact = false, testID }: NutrientPillsProps) {
  if (compact) {
    return (
      <Text variant="body.sm" color="textSecondary" testID={testID}>
        {MACROS.map((m) => `${m.label[0]} ${formatG(nutrients[m.key])}g`).join(' · ')}
      </Text>
    );
  }
  return (
    <View style={styles.row} testID={testID}>
      {MACROS.map((m) => (
        <View
          key={m.key}
          style={styles.pill}
          accessible
          accessibilityLabel={`${m.label} ${formatG(nutrients[m.key])} grams`}
        >
          <View style={[styles.dot, { backgroundColor: m.color }]} />
          <Text variant="numeric.md">
            {formatG(nutrients[m.key])}
            <Text variant="body.sm" color="textSecondary">
              {' '}
              g
            </Text>
          </Text>
          <Text variant="label.sm" color="textSecondary">
            {m.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space[2] },
  pill: {
    flex: 1,
    paddingVertical: space[3],
    paddingHorizontal: space[2],
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 2,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginBottom: 2 },
});
