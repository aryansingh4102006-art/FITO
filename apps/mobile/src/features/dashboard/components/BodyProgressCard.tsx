import { Plus, Scale, Target } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { colors, motion, radius, space } from '@/theme';
import { Button, Card, Icon, PressableScale, Sparkline, Text } from '@/ui';
import { dayLabel, formatMass, formatMassDelta, type BodyUnits } from '@/features/progress';
import { towardsGoal, type BodyView } from '../home-model';

export interface BodyProgressCardProps {
  body: BodyView;
  units: BodyUnits;
  onLogWeight: () => void;
  onOpenGoal: () => void;
  onOpenProgress: () => void;
}

/** Latest weight, the change over about a month, a small trend line and the weight goal. */
export function BodyProgressCard({
  body,
  units,
  onLogWeight,
  onOpenGoal,
  onOpenProgress,
}: BodyProgressCardProps) {
  if (!body.latest)
    return (
      <Card testID="body-empty">
        <View style={styles.row}>
          <View style={styles.iconTile}>
            <Icon icon={Scale} size={20} color="primary" />
          </View>
          <View style={styles.flex}>
            <Text variant="heading.sm">Track your body weight</Text>
            <Text variant="body.sm" color="textSecondary">
              Log a weigh-in and your trend and goal progress appear here.
            </Text>
          </View>
        </View>
        <View style={styles.top}>
          <Button
            label="Add body weight"
            leftIcon={Plus}
            variant="secondary"
            onPress={onLogWeight}
            testID="body-log-first"
          />
        </View>
      </Card>
    );

  const better = towardsGoal(body);
  const change = body.change;
  return (
    <Card
      onPress={onOpenProgress}
      testID="body-card"
      accessibilityLabel={`Body weight ${formatMass(body.latest.kg, units)}${change ? `, ${formatMassDelta(change.kg, units)} since ${dayLabel(change.fromDate)}` : ''}`}
      accessibilityHint="Opens Progress"
    >
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text variant="label.sm" color="textMuted">
            Latest weight
          </Text>
          <Text variant="display.lg" testID="body-latest">
            {formatMass(body.latest.kg, units)}
          </Text>
          <Text variant="body.sm" color="textSecondary">
            {`Logged ${dayLabel(body.latest.localDate)}`}
          </Text>
        </View>
        <View style={styles.trend}>
          {body.trend.length > 1 ? <Sparkline values={body.trend} width={112} height={44} /> : null}
          {change ? (
            <View
              style={[styles.delta, better === true ? styles.deltaGood : null]}
              testID="body-change"
            >
              <Text variant="label.md" color={better === true ? 'primary' : 'textSecondary'}>
                {formatMassDelta(change.kg, units)}
              </Text>
              <Text variant="body.sm" color="textMuted">
                {`since ${dayLabel(change.fromDate)}`}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {body.goal ? (
        <PressableScale
          onPress={onOpenGoal}
          accessibilityRole="button"
          accessibilityLabel={`Weight goal ${formatMass(body.goal.targetKg, units)}, ${body.goal.progressPct} percent there`}
          style={styles.goal}
          testID="body-goal"
        >
          <View style={styles.goalHead}>
            <Text variant="label.md">{`Goal ${formatMass(body.goal.targetKg, units)}`}</Text>
            <Text variant="label.md" color="primary">
              {`${Math.round(body.goal.progressPct)}%`}
            </Text>
          </View>
          <GoalBar pct={body.goal.progressPct} />
          <Text variant="body.sm" color="textSecondary">
            {body.goal.reached
              ? 'Goal reached. Set a new one when you are ready.'
              : `${formatMass(body.goal.remainingKg, units)} to go`}
          </Text>
        </PressableScale>
      ) : (
        <PressableScale
          onPress={onOpenGoal}
          accessibilityRole="button"
          accessibilityLabel="Set a weight goal"
          style={[styles.goal, styles.goalEmpty]}
          testID="body-set-goal"
        >
          <Icon icon={Target} size={18} color="primary" />
          <Text variant="label.md" color="primary">
            Set a weight goal
          </Text>
        </PressableScale>
      )}
    </Card>
  );
}

function GoalBar({ pct }: { pct: number }) {
  const reduceMotion = useReducedMotion();
  const target = Math.max(0, Math.min(100, pct)) / 100;
  const fill = useSharedValue(reduceMotion ? target : 0);
  useEffect(() => {
    fill.set(
      reduceMotion
        ? target
        : withTiming(target, { duration: motion.ring, easing: Easing.bezier(0.2, 0, 0, 1) }),
    );
  }, [fill, target, reduceMotion]);
  const style = useAnimatedStyle(() => ({ width: `${fill.get() * 100}%` }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.fill, style]} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  top: { marginTop: space[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trend: { alignItems: 'flex-end', gap: space[2] },
  delta: {
    alignItems: 'flex-end',
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderRadius: radius.sm,
    backgroundColor: colors.cardPressed,
  },
  deltaGood: { backgroundColor: colors.primaryTint },
  goal: {
    marginTop: space[4],
    padding: space[3],
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    gap: space[2],
  },
  goalEmpty: { flexDirection: 'row', alignItems: 'center' },
  goalHead: { flexDirection: 'row', justifyContent: 'space-between' },
  track: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.primary },
});
