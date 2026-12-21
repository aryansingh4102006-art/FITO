import type { DashboardSummary } from '@fito/shared';
import { StyleSheet, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { dataColors, space } from '@/theme';
import { Card, MacroBar, ProgressRing, Text } from '@/ui';

export interface CaloriesCardProps {
  nutrition: DashboardSummary['nutrition'];
  onPress?: () => void;
}

export function CaloriesCard({ nutrition, onPress }: CaloriesCardProps) {
  const { targetKcal, consumedKcal, protein, carbs, fat } = nutrition;
  const remaining = targetKcal - consumedKcal;
  const over = remaining < 0;

  return (
    <Card
      variant="hero"
      onPress={onPress}
      testID="calories-card"
      accessibilityLabel="Today's nutrition"
      accessibilityHint="Opens the Nutrition tab"
    >
      <View style={styles.top}>
        <ProgressRing
          progress={consumedKcal / targetKcal}
          gradient
          size={148}
          strokeWidth={13}
          accessibilityLabel={`${formatInteger(consumedKcal)} of ${formatInteger(targetKcal)} calories eaten`}
        >
          <Text variant="display.xl" style={styles.ringValue} testID="kcal-remaining">
            {formatInteger(Math.abs(remaining))}
          </Text>
          <Text variant="label.sm" color="textSecondary">
            {over ? 'kcal over' : 'kcal left'}
          </Text>
        </ProgressRing>

        <View style={styles.stats}>
          <Text variant="label.sm" color="primary">
            Today
          </Text>
          <Stat label="Eaten" value={formatInteger(consumedKcal)} />
          <View style={styles.divider} />
          <Stat label="Target" value={formatInteger(targetKcal)} />
        </View>
      </View>

      <View style={styles.macros}>
        <MacroBar
          label="Protein"
          consumed={protein.consumedG}
          target={protein.targetG}
          color={dataColors.protein}
        />
        <MacroBar
          label="Carbs"
          consumed={carbs.consumedG}
          target={carbs.targetG}
          color={dataColors.carbs}
        />
        <MacroBar
          label="Fat"
          consumed={fat.consumedG}
          target={fat.targetG}
          color={dataColors.fat}
        />
      </View>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text variant="heading.lg">{value}</Text>
      <Text variant="body.sm" color="textSecondary">
        {label} · kcal
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space[5] },
  ringValue: { fontSize: 40, lineHeight: 44 },
  stats: { flex: 1, gap: space[3] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: dataColors.neutral },
  macros: { marginTop: space[5], gap: space[4] },
});
