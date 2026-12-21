import type { DashboardSummary } from '@fito/shared';
import { Check } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Card, Icon, Text } from '@/ui';

export interface WeekStripProps {
  week: DashboardSummary['week'];
  todayLocalDate: string;
  weekdayInitials: string[];
}

export function WeekStrip({ week, todayLocalDate, weekdayInitials }: WeekStripProps) {
  const trainedCount = week.filter((d) => d.trained).length;
  return (
    <Card testID="week-strip">
      <View style={styles.header}>
        <Text variant="heading.sm">This week</Text>
        <Text variant="body.sm" color="textSecondary">
          {trainedCount} {trainedCount === 1 ? 'session' : 'sessions'}
        </Text>
      </View>
      <View style={styles.days}>
        {week.map((day, i) => {
          const isToday = day.localDate === todayLocalDate;
          const label = `${weekdayInitials[i] ?? ''}${isToday ? ', today' : ''}: ${day.trained ? 'trained' : 'no workout'}`;
          return (
            <View key={day.localDate} style={styles.day} accessible accessibilityLabel={label}>
              <Text variant="label.sm" color={isToday ? 'primary' : 'textMuted'}>
                {weekdayInitials[i]}
              </Text>
              <View
                style={[
                  styles.dot,
                  day.trained && styles.dotTrained,
                  isToday && !day.trained && styles.dotToday,
                ]}
              >
                {day.trained ? (
                  <Icon icon={Check} size={16} color="onPrimary" strokeWidth={3} />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: space[4],
  },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: space[2] },
  dot: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotTrained: { backgroundColor: colors.primary },
  dotToday: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primaryTint },
});
