import { KCAL_PER_G, type MeResponse } from '@fito/shared';
import { Info } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { formatInteger, formatSigned } from '@/lib/format';
import { colors, dataColors, motion, radius, space } from '@/theme';
import { Card, Icon, ProgressRing, Text } from '@/ui';
import { GOALS, labelOf } from '../options';

export interface PlanRevealProps {
  me: MeResponse;
}

/** The result of onboarding: the calculated targets, and exactly how they were worked out. */
export function PlanReveal({ me }: PlanRevealProps) {
  const reduceMotion = useReducedMotion();
  const enter = (i: number) =>
    reduceMotion ? undefined : FadeInDown.duration(motion.slow).delay(120 + 90 * i);
  const targets = me.targets;
  const goal = labelOf(GOALS, me.fitness?.goal);

  if (!targets) {
    return (
      <Text variant="body.lg" color="textSecondary">
        Your profile is saved. Your targets will appear on Home.
      </Text>
    );
  }

  const macros = [
    {
      label: 'Protein',
      grams: targets.proteinG,
      kcal: targets.proteinG * KCAL_PER_G.protein,
      color: dataColors.protein,
    },
    {
      label: 'Carbs',
      grams: targets.carbsG,
      kcal: targets.carbsG * KCAL_PER_G.carbs,
      color: dataColors.carbs,
    },
    {
      label: 'Fat',
      grams: targets.fatG,
      kcal: targets.fatG * KCAL_PER_G.fat,
      color: dataColors.fat,
    },
  ];
  const inputs = targets.inputs;

  return (
    <View style={styles.root} testID="plan-reveal">
      <Animated.View entering={enter(0)}>
        <Card variant="hero">
          <View style={styles.hero}>
            <ProgressRing
              progress={1}
              gradient
              size={168}
              strokeWidth={14}
              accessibilityLabel={`${formatInteger(targets.kcal)} calories per day`}
            >
              <Text variant="display.xl" style={styles.kcal} testID="plan-kcal">
                {formatInteger(targets.kcal)}
              </Text>
              <Text variant="label.sm" color="textSecondary">
                kcal / day
              </Text>
            </ProgressRing>
            <Text variant="body.md" color="textSecondary" align="center">
              Daily target for {goal.toLowerCase() || 'your goal'}
            </Text>
          </View>
        </Card>
      </Animated.View>

      <Animated.View entering={enter(1)} style={styles.macros}>
        {macros.map((m) => (
          <View
            key={m.label}
            style={styles.macro}
            accessible
            accessibilityLabel={`${m.label}: ${m.grams} grams a day`}
            testID={`plan-${m.label.toLowerCase()}`}
          >
            <View style={[styles.swatch, { backgroundColor: m.color }]} />
            <Text variant="heading.lg">
              {m.grams}
              <Text variant="body.md" color="textSecondary">
                {' '}
                g
              </Text>
            </Text>
            <Text variant="label.sm" color="textSecondary">
              {m.label}
            </Text>
            <Text variant="body.sm" color="textMuted">
              {Math.round((m.kcal / targets.kcal) * 100)}% of kcal
            </Text>
          </View>
        ))}
      </Animated.View>

      {inputs ? (
        <Animated.View entering={enter(2)}>
          <Card>
            <View style={styles.math}>
              <Text variant="label.sm" color="primary">
                How we worked it out
              </Text>
              <MathRow label="Resting burn (BMR)" value={`${formatInteger(inputs.bmr)} kcal`} />
              <MathRow
                label="With your activity (TDEE)"
                value={`${formatInteger(inputs.tdee)} kcal`}
              />
              <MathRow
                label={`Goal adjustment · ${goal}`}
                value={
                  inputs.goalAdjustmentPct === 0
                    ? 'none'
                    : `${formatSigned(inputs.goalAdjustmentPct, 0)}%`
                }
              />
              <View style={styles.divider} />
              <MathRow
                label="Your daily target"
                value={`${formatInteger(targets.kcal)} kcal`}
                strong
              />
              {inputs.flooredToMinimum ? (
                <Text variant="body.sm" color="warning" testID="plan-floored">
                  Raised to FITO’s safe minimum: we never suggest eating less than this.
                </Text>
              ) : null}
            </View>
          </Card>
        </Animated.View>
      ) : null}

      <Animated.View entering={enter(3)} style={styles.note}>
        <Icon icon={Info} size={16} color="textMuted" />
        <Text variant="body.sm" color="textMuted" style={styles.noteText}>
          Calculated with the Mifflin–St Jeor equation from your answers. It is an estimate, not
          medical advice. Update your profile as your weight changes and your targets follow.
        </Text>
      </Animated.View>
    </View>
  );
}

function MathRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <View style={styles.mathRow}>
      <Text
        variant={strong ? 'label.md' : 'body.md'}
        color={strong ? 'textPrimary' : 'textSecondary'}
      >
        {label}
      </Text>
      <Text variant="numeric.md" color={strong ? 'primary' : 'textPrimary'}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[4] },
  hero: { alignItems: 'center', gap: space[4] },
  kcal: { fontSize: 44, lineHeight: 48 },
  macros: { flexDirection: 'row', gap: space[3] },
  macro: {
    flex: 1,
    gap: 2,
    padding: space[4],
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  swatch: { width: 24, height: 4, borderRadius: radius.full, marginBottom: space[2] },
  math: { gap: space[3] },
  mathRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  note: { flexDirection: 'row', gap: space[2], alignItems: 'flex-start' },
  noteText: { flex: 1 },
});
