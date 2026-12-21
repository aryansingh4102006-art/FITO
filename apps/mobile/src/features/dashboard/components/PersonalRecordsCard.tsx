import type { DashboardSummary } from '@fito/shared';
import { Trophy } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { formatShortLocalDate } from '@/lib/dates';
import { colors, radius, space } from '@/theme';
import { Card, Icon, ListItem } from '@/ui';

export function PersonalRecordsCard({ records }: { records: DashboardSummary['personalRecords'] }) {
  return (
    <Card testID="personal-records" padding={space[4]}>
      {records.map((pr, i) => (
        <View key={`${pr.exerciseName}-${pr.achievedOn}`}>
          {i > 0 ? <View style={styles.divider} /> : null}
          <ListItem
            title={pr.exerciseName}
            subtitle={`Estimated 1RM · ${formatShortLocalDate(pr.achievedOn)}`}
            trailing={`${pr.estimatedOneRepMaxKg} kg`}
            leading={
              <View style={styles.trophy}>
                <Icon icon={Trophy} size={18} color="warning" strokeWidth={2} />
              </View>
            }
          />
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  trophy: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: space[1],
  },
});
