import { Dumbbell, Drumstick, Flame, Trophy } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { colors, dataColors, space } from '@/theme';
import { Card, Icon, Text, type IconComponent } from '@/ui';
import type { NutritionView } from '../home-model';
import { ProgressBar } from './ProgressBar';

export interface DailyGoalsCardProps {
  /** Null while today's nutrition loads or fails (its own card shows why). */
  nutrition: NutritionView | null;
  /** Workouts this week against the weekly target; null while training loads or fails. */
  workouts: { sessions: number; target: number | null } | null;
}

interface Goal {
  key: string;
  label: string;
  icon: IconComponent;
  color: string;
  /** "650", or null when unavailable. */
  value: string | null;
  /** " / 2,650 kcal". */
  of: string;
  progress: number;
  /** Shown instead of the value when there is nothing to measure against. */
  fallback: string;
}

/**
 * Calories and protein for today, and workouts for the week: the three goals FITO tracks. There
 * is no water goal because FITO does not track water.
 */
export function DailyGoalsCard({ nutrition, workouts }: DailyGoalsCardProps) {
  const targets = nutrition && nutrition.targetKcal !== null ? nutrition : null;
  const goals: Goal[] = [
    {
      key: 'calories',
      label: 'Calories',
      icon: Flame,
      color: dataColors.kcal,
      value: targets ? formatInteger(targets.consumedKcal) : null,
      of: targets ? ` / ${formatInteger(targets.targetKcal ?? 0)} kcal` : '',
      progress: targets?.targetKcal ? targets.consumedKcal / targets.targetKcal : 0,
      fallback: nutrition ? 'Not set' : '—',
    },
    {
      key: 'protein',
      label: 'Protein',
      icon: Drumstick,
      color: dataColors.protein,
      value: targets ? formatInteger(targets.protein.consumed) : null,
      of: targets ? ` / ${formatInteger(targets.protein.target)} g` : '',
      progress: targets?.protein.target ? targets.protein.consumed / targets.protein.target : 0,
      fallback: nutrition ? 'Not set' : '—',
    },
    {
      key: 'workouts',
      label: 'Workouts',
      icon: Dumbbell,
      color: colors.secondary,
      value: workouts ? String(workouts.sessions) : null,
      of: workouts ? (workouts.target ? ` / ${workouts.target} this week` : ' this week') : '',
      progress: workouts?.target ? workouts.sessions / workouts.target : 0,
      fallback: '—',
    },
  ];

  return (
    <Card testID="daily-goals" padding={space[4]}>
      <View style={styles.title}>
        <Icon icon={Trophy} size={20} color="warning" />
        <Text variant="heading.sm" accessibilityRole="header">
          Your Goals
        </Text>
      </View>
      <View style={styles.row}>
        {goals.map((g, i) => (
          <View
            key={g.key}
            style={[styles.goal, i > 0 && styles.separated]}
            testID={`goal-${g.key}`}
            accessible
            accessibilityLabel={
              g.value === null
                ? `${g.label}: ${g.fallback === '—' ? 'unavailable' : g.fallback}`
                : `${g.label}: ${g.value}${g.of}`
            }
          >
            <View style={styles.label}>
              <Icon icon={g.icon} size={16} rawColor={g.color} />
              <Text variant="body.sm" color="textSecondary" numberOfLines={1}>
                {g.label}
              </Text>
            </View>
            <Text variant="label.md" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {g.value ?? g.fallback}
              <Text variant="body.sm" color="textMuted">
                {g.of}
              </Text>
            </Text>
            <ProgressBar progress={g.progress} color={g.color} />
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  row: { flexDirection: 'row', marginTop: space[4] },
  goal: { flex: 1, minWidth: 0, gap: space[2], paddingHorizontal: space[2] },
  separated: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderStrong },
  label: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
});
