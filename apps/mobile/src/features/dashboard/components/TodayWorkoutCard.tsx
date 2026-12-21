import type { DashboardSummary } from '@fito/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowUpRight, Clock, Dumbbell } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, radius, space } from '@/theme';
import { Icon, PressableScale, Text } from '@/ui';

export interface TodayWorkoutCardProps {
  workout: NonNullable<DashboardSummary['todayWorkout']>;
  onPress: () => void;
}

/** Hero training card. Uses a vector energy motif until licensed photography is sourced (DESIGN_SYSTEM.md §6). */
export function TodayWorkoutCard({ workout, onPress }: TodayWorkoutCardProps) {
  return (
    <PressableScale
      onPress={onPress}
      testID="today-workout-card"
      accessibilityLabel={`Today's session: ${workout.name}, ${workout.exerciseCount} exercises, about ${workout.estimatedMinutes} minutes`}
      accessibilityHint="Opens Train"
      style={styles.card}
    >
      <LinearGradient
        colors={[colors.primary, colors.secondary]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg style={styles.motif} width={220} height={220} viewBox="0 0 220 220">
        <Circle
          cx="150"
          cy="70"
          r="88"
          stroke={colors.onPrimary}
          strokeOpacity={0.1}
          strokeWidth="18"
          fill="none"
        />
        <Circle
          cx="150"
          cy="70"
          r="46"
          stroke={colors.onPrimary}
          strokeOpacity={0.08}
          strokeWidth="12"
          fill="none"
        />
        <Path
          d="M20 200 L120 100 L150 130 L215 65"
          stroke={colors.onPrimary}
          strokeOpacity={0.14}
          strokeWidth="10"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>

      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text variant="label.sm" color="onPrimary" style={styles.eyebrow}>
            {"Today's session"}
          </Text>
          <View style={styles.arrow}>
            <Icon icon={ArrowUpRight} size={20} color="primary" strokeWidth={2.25} />
          </View>
        </View>

        <Text variant="display.lg" color="onPrimary" style={styles.title}>
          {workout.name}
        </Text>

        <View style={styles.chips}>
          {workout.focus.map((f) => (
            <View key={f} style={styles.chip}>
              <Text variant="label.sm" color="onPrimary">
                {f}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.meta}>
          <Meta icon={Dumbbell} label={`${workout.exerciseCount} exercises`} />
          <Meta icon={Clock} label={`${workout.estimatedMinutes} min`} />
        </View>
      </View>
    </PressableScale>
  );
}

function Meta({ icon, label }: { icon: typeof Clock; label: string }) {
  return (
    <View style={styles.metaItem}>
      <Icon icon={icon} size={16} color="onPrimary" strokeWidth={2} />
      <Text variant="label.md" color="onPrimary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, overflow: 'hidden', minHeight: 196 },
  motif: { position: 'absolute', right: -40, top: -30 },
  content: { padding: space[5], gap: space[3], flex: 1 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { opacity: 0.75 },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 40, lineHeight: 42 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    paddingHorizontal: space[3],
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.onPrimaryTint,
  },
  meta: { flexDirection: 'row', gap: space[5], marginTop: space[1] },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
});
