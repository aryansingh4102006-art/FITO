import type { WorkoutSummaryItem } from '@fito/shared';
import { ChevronRight, Clock, Layers, Trophy, Weight } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { formatNumber, fromKg, type WeightUnit } from '@/lib/training/workout';
import { space } from '@/theme';
import { Badge, Card, Icon, Text } from '@/ui';
import { formatDay, formatDuration } from '../hooks';

/** A workout in history: date, name, duration, sets, volume and PRs. */
export function WorkoutCard({
  workout,
  unit,
  onPress,
}: {
  workout: WorkoutSummaryItem;
  unit: WeightUnit;
  onPress: () => void;
}) {
  const volume = fromKg(workout.totalVolumeKg, unit);
  return (
    <Card
      onPress={onPress}
      testID={`workout-${workout.id}`}
      accessibilityLabel={`${workout.name}, ${formatDay(workout.localDate)}`}
    >
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text variant="label.sm" color="textMuted">
            {formatDay(workout.localDate)}
          </Text>
          <Text variant="heading.sm" numberOfLines={1}>
            {workout.name}
          </Text>
        </View>
        {workout.prCount > 0 ? (
          <Badge
            tone="primary"
            icon={Trophy}
            label={workout.prCount === 1 ? '1 PR' : `${workout.prCount} PRs`}
          />
        ) : null}
        <Icon icon={ChevronRight} size={20} color="textMuted" />
      </View>
      <Text variant="body.sm" color="textSecondary" numberOfLines={1} style={styles.names}>
        {workout.exerciseNames.join(' · ')}
        {workout.exerciseCount > workout.exerciseNames.length
          ? ` +${workout.exerciseCount - workout.exerciseNames.length}`
          : ''}
      </Text>
      <View style={styles.meta}>
        <Meta icon={Clock} label={formatDuration(workout.durationSec)} />
        <Meta icon={Layers} label={`${workout.totalSets} sets`} />
        <Meta
          icon={Weight}
          label={`${volume >= 1000 ? formatInteger(Math.round(volume)) : formatNumber(volume)} ${unit}`}
        />
      </View>
    </Card>
  );
}

function Meta({ icon, label }: { icon: typeof Clock; label: string }) {
  return (
    <View style={styles.metaItem}>
      <Icon icon={icon} size={16} color="textMuted" />
      <Text variant="body.sm" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1, gap: 2 },
  names: { marginTop: space[2] },
  meta: { flexDirection: 'row', gap: space[4], marginTop: space[3] },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
});
