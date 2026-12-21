import {
  PR_LABELS,
  type Achievement,
  type AchievementCategory,
  type AchievementsResponse,
} from '@fito/shared';
import {
  Apple,
  Award,
  CalendarCheck,
  Dumbbell,
  Lock,
  Scale,
  Trophy,
  type LucideIcon,
} from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Card, Icon, Text } from '@/ui';
import { formatPr } from '@/features/training/screens/TrainScreen';
import type { WeightUnit } from '@/lib/training/workout';
import { dayLabel } from '../format';

export const CATEGORY_ICONS: Record<AchievementCategory, LucideIcon> = {
  training: Dumbbell,
  consistency: CalendarCheck,
  strength: Trophy,
  nutrition: Apple,
  body: Scale,
};

export const CATEGORY_LABELS: Record<AchievementCategory, string> = {
  training: 'Training',
  consistency: 'Consistency',
  strength: 'Strength',
  nutrition: 'Nutrition',
  body: 'Body',
};

/** Unlocked ones newest first; then the locked one closest to done. */
export function highlights(list: readonly Achievement[]) {
  const unlocked = list
    .filter((a) => a.achieved)
    .sort((a, b) => ((a.achievedOn ?? '') < (b.achievedOn ?? '') ? 1 : -1));
  const next = list
    .filter((a) => !a.achieved)
    .sort(
      (a, b) => b.progress.current / b.progress.target - a.progress.current / a.progress.target,
    )[0];
  return { unlocked, next: next ?? null };
}

export function AchievementBadge({
  achievement,
  compact = false,
}: {
  achievement: Achievement;
  compact?: boolean;
}) {
  const done = achievement.achieved;
  const pct = Math.round((achievement.progress.current / achievement.progress.target) * 100);
  return (
    <View
      style={[styles.badge, done ? styles.badgeDone : null, compact ? styles.badgeCompact : null]}
      accessible
      accessibilityLabel={`${achievement.title}. ${achievement.description} ${done ? `Unlocked ${dayLabel(achievement.achievedOn ?? '')}.` : `${pct} percent there.`}`}
      testID={`achievement-${achievement.id}`}
    >
      <View style={[styles.medal, done ? styles.medalDone : null]}>
        <Icon
          icon={done ? CATEGORY_ICONS[achievement.category] : Lock}
          size={20}
          color={done ? 'onPrimary' : 'textMuted'}
        />
      </View>
      <Text
        variant="label.md"
        align="center"
        numberOfLines={2}
        color={done ? 'textPrimary' : 'textSecondary'}
      >
        {achievement.title}
      </Text>
      {done ? (
        <Text variant="body.sm" color="primary" align="center">
          {dayLabel(achievement.achievedOn ?? '')}
        </Text>
      ) : (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${pct}%` }]} />
        </View>
      )}
    </View>
  );
}

export function AchievementsCard({
  data,
  unit,
  onOpen,
}: {
  data: AchievementsResponse;
  unit: WeightUnit;
  onOpen: () => void;
}) {
  const { unlocked, next } = highlights(data.achievements);
  const shown = [...unlocked.slice(0, next ? 2 : 3), ...(next ? [next] : [])];
  return (
    <Card onPress={onOpen} testID="achievements-card" accessibilityLabel="Achievements and records">
      <View style={styles.headRow}>
        <Icon icon={Award} size={20} color="primary" />
        <Text variant="heading.sm" style={styles.flex}>
          {unlocked.length} of {data.achievements.length} unlocked
        </Text>
      </View>
      <View style={styles.badgeRow}>
        {shown.map((a) => (
          <AchievementBadge key={a.id} achievement={a} compact />
        ))}
      </View>
      {data.recentPrs.length > 0 ? (
        <View style={styles.prs}>
          <Text variant="label.sm" color="textMuted">
            Recent records
          </Text>
          {data.recentPrs.slice(0, 3).map((pr) => (
            <View key={`${pr.sessionId}-${pr.exerciseId}-${pr.type}`} style={styles.prRow}>
              <Icon icon={Trophy} size={16} color="primary" />
              <Text variant="body.md" style={styles.flex} numberOfLines={1}>
                {pr.exerciseName} · {PR_LABELS[pr.type]}
              </Text>
              <Text variant="numeric.md" color="primary">
                {formatPr(pr, unit)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  badgeRow: { flexDirection: 'row', gap: space[2], marginTop: space[4] },
  badge: {
    flex: 1,
    alignItems: 'center',
    gap: space[2],
    padding: space[3],
    borderRadius: radius.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badgeCompact: { minHeight: 132 },
  badgeDone: { borderColor: colors.primaryBorder, backgroundColor: colors.primaryTint },
  medal: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalDone: { backgroundColor: colors.primary },
  progressTrack: {
    alignSelf: 'stretch',
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.border,
  },
  progressFill: { height: 4, borderRadius: radius.full, backgroundColor: colors.textSecondary },
  prs: {
    gap: space[3],
    marginTop: space[4],
    paddingTop: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  prRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
});
