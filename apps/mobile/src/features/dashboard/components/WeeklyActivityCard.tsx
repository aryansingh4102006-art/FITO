import { Check } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Card, Icon, ProgressRing, Text } from '@/ui';
import { formatVolume, type BodyUnits } from '@/features/progress';
import { durationLabel, type WeekView } from '../home-model';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export interface WeeklyActivityCardProps {
  week: WeekView;
  units: BodyUnits;
  onPress: () => void;
}

/** This week Monday to Sunday, frequency against the profile's target, and 12-week consistency. */
export function WeeklyActivityCard({ week, units, onPress }: WeeklyActivityCardProps) {
  const target = week.target;
  return (
    <Card
      onPress={onPress}
      testID="weekly-activity"
      accessibilityLabel={`This week: ${week.sessions} workouts on ${week.activeDays} active days${target ? `, target ${target}` : ''}${week.consistency ? `. Consistency ${week.consistency.pct} percent over ${week.consistency.weeks} weeks` : ''}`}
      accessibilityHint="Opens Progress"
    >
      <View style={styles.days}>
        {week.days.map((d, i) => (
          <View
            key={d.localDate}
            style={styles.day}
            accessible
            accessibilityLabel={`${WEEKDAY_NAMES[i] ?? ''}${d.isToday ? ', today' : ''}: ${d.trained ? 'trained' : d.isFuture ? 'coming up' : 'rest'}`}
          >
            <Text variant="label.sm" color={d.isToday ? 'primary' : 'textMuted'}>
              {WEEKDAYS[i]}
            </Text>
            <View
              style={[
                styles.dot,
                d.trained && styles.dotTrained,
                d.isToday && !d.trained && styles.dotToday,
                d.isFuture && styles.dotFuture,
              ]}
            >
              {d.trained ? <Icon icon={Check} size={16} color="onPrimary" strokeWidth={3} /> : null}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.stats}>
        <Stat
          label="Workouts"
          value={target ? `${week.sessions}/${target}` : String(week.sessions)}
          testID="week-sessions"
        />
        <Stat label="Active days" value={`${week.activeDays}/7`} testID="week-active-days" />
        <View style={styles.consistency} testID="week-consistency">
          {week.consistency ? (
            <>
              <ProgressRing
                progress={week.consistency.pct / 100}
                size={52}
                strokeWidth={5}
                color={colors.secondary}
                accessibilityLabel={`Consistency ${week.consistency.pct} percent`}
              >
                <Text variant="label.md">{`${Math.round(week.consistency.pct)}%`}</Text>
              </ProgressRing>
              <Text variant="body.sm" color="textSecondary" align="center">
                {`Consistency · ${week.consistency.weeks} wk`}
              </Text>
            </>
          ) : (
            <Text variant="body.sm" color="textMuted" align="center">
              Consistency appears after your first weeks
            </Text>
          )}
        </View>
      </View>

      <Text variant="body.sm" color="textMuted" style={styles.foot} testID="week-totals">
        {week.sessions > 0
          ? `${formatVolume(week.volumeKg, units)} lifted · ${durationLabel(week.durationSec)} trained`
          : target
            ? `Aim for ${target} ${target === 1 ? 'workout' : 'workouts'} this week.`
            : 'Your first workout this week starts the count.'}
      </Text>
    </Card>
  );
}

function Stat({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="heading.lg" testID={testID}>
        {value}
      </Text>
      <Text variant="body.sm" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}

const DOT = 34;

const styles = StyleSheet.create({
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: space[2] },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotTrained: { backgroundColor: colors.primary },
  dotToday: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primaryTint },
  dotFuture: { opacity: 0.5 },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[5],
    paddingTop: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: space[3],
  },
  stat: { flex: 1 },
  consistency: { flex: 1.2, alignItems: 'center', gap: space[1] },
  foot: { marginTop: space[4] },
});
