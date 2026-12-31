import type { Nutrients } from '@fito/shared';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { colors, dataColors, radius, space } from '@/theme';
import { Text } from '@/ui';
import { LABEL_WIDTH, MIN_LABEL_SCALE, minLabelBox } from './label-fit';

const formatG = (g: number) => (g >= 10 ? String(Math.round(g)) : String(Math.round(g * 10) / 10));

const MACROS = [
  { key: 'proteinG', label: 'Protein', color: dataColors.protein },
  { key: 'carbsG', label: 'Carbs', color: dataColors.carbs },
  { key: 'fatG', label: 'Fat', color: dataColors.fat },
  { key: 'fiberG', label: 'Fibre', color: colors.textSecondary },
] as const;
/** Pills go in pairs, so when four do not fit on one line they wrap 2×2, never 3 + 1. */
const PAIRS = [
  [MACROS[0], MACROS[1]],
  [MACROS[2], MACROS[3]],
] as const;
/** A pill's horizontal padding and its 1 dp border on each side. */
const PILL_CHROME = space[2] * 2 + 2;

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
  return <MacroPills nutrients={nutrients} testID={testID} />;
}

function MacroPills({ nutrients, testID }: { nutrients: Nutrients; testID?: string }) {
  const { fontScale } = useWindowDimensions();
  // Two pills and the gap between them, each pill wide enough for its label at the smallest
  // size it may shrink to. When two pairs do not fit side by side, the second wraps below.
  const pairMin = (minLabelBox(LABEL_WIDTH.pill, fontScale) + PILL_CHROME) * 2 + space[2];
  return (
    <View style={styles.row} testID={testID}>
      {PAIRS.map((pair, i) => (
        <View
          key={pair[0].key}
          style={[styles.pair, { minWidth: pairMin }]}
          testID={testID ? `${testID}-pair-${i}` : undefined}
        >
          {pair.map((m) => (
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
              <Text
                variant="label.sm"
                color="textSecondary"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={MIN_LABEL_SCALE}
              >
                {m.label}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  // Equal pairs (flex basis 0) of equal pills: on one line each pill is exactly a quarter of
  // the row less the gaps, as before pairs were introduced.
  pair: { flexDirection: 'row', gap: space[2], flexGrow: 1, flexBasis: 0 },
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
