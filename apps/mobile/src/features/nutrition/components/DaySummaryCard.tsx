import type { Nutrients, NutritionTargetsView } from '@fito/shared';
import { StyleSheet, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { colors, dataColors, space } from '@/theme';
import { Card, MacroBar, ProgressRing, Text } from '@/ui';

export interface DaySummaryCardProps {
  totals: Nutrients;
  targets: NutritionTargetsView | null;
}

/** A day's intake against the user's targets (or the totals alone before targets exist). */
export function DaySummaryCard({ totals, targets }: DaySummaryCardProps) {
  const remaining = targets ? targets.kcal - totals.kcal : null;
  return (
    <Card variant="hero" testID="day-summary">
      <View style={styles.top}>
        <ProgressRing
          progress={targets ? totals.kcal / targets.kcal : 0}
          gradient
          size={128}
          strokeWidth={12}
          accessibilityLabel={
            targets
              ? `${formatInteger(totals.kcal)} of ${formatInteger(targets.kcal)} calories eaten`
              : `${formatInteger(totals.kcal)} calories eaten`
          }
        >
          <Text variant="display.lg" testID="day-kcal-remaining">
            {formatInteger(remaining === null ? totals.kcal : Math.abs(remaining))}
          </Text>
          <Text variant="label.sm" color="textSecondary">
            {remaining === null ? 'kcal' : remaining < 0 ? 'kcal over' : 'kcal left'}
          </Text>
        </ProgressRing>
        <View style={styles.stats}>
          <Stat label="Eaten" value={formatInteger(totals.kcal)} testID="day-kcal-eaten" />
          <View style={styles.divider} />
          <Stat label="Target" value={targets ? formatInteger(targets.kcal) : '—'} />
          <Text variant="body.sm" color="textSecondary">
            Fibre {formatInteger(totals.fiberG)} g
          </Text>
        </View>
      </View>
      <View style={styles.macros}>
        <MacroBar
          label="Protein"
          consumed={totals.proteinG}
          target={targets?.proteinG ?? 0}
          color={dataColors.protein}
          testID="day-protein"
        />
        <MacroBar
          label="Carbs"
          consumed={totals.carbsG}
          target={targets?.carbsG ?? 0}
          color={dataColors.carbs}
        />
        <MacroBar
          label="Fat"
          consumed={totals.fatG}
          target={targets?.fatG ?? 0}
          color={dataColors.fat}
        />
      </View>
    </Card>
  );
}

function Stat({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View>
      <Text variant="heading.lg" testID={testID}>
        {value}
      </Text>
      <Text variant="body.sm" color="textSecondary">
        {label} · kcal
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space[5] },
  stats: { flex: 1, gap: space[2] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  macros: { marginTop: space[5], gap: space[4] },
});
