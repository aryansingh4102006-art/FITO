import { ChartNoAxesCombined, Dumbbell, Scale, Utensils } from 'lucide-react-native';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Icon, PressableScale, Text, type IconComponent } from '@/ui';

export interface QuickActionsProps {
  onLogFood: () => void;
  onStartWorkout: () => void;
  onAddWeight: () => void;
  onViewProgress: () => void;
}

/** Four columns from 360 dp wide, two rows of two on narrower phones. */
export function quickActionColumns(screenWidth: number): 2 | 4 {
  return screenWidth >= 360 ? 4 : 2;
}

export function QuickActions({
  onLogFood,
  onStartWorkout,
  onAddWeight,
  onViewProgress,
}: QuickActionsProps) {
  const { width } = useWindowDimensions();
  const columns = quickActionColumns(width);
  const actions: { key: string; label: string; icon: IconComponent; onPress: () => void }[] = [
    { key: 'food', label: 'Log food', icon: Utensils, onPress: onLogFood },
    { key: 'workout', label: 'Start workout', icon: Dumbbell, onPress: onStartWorkout },
    { key: 'weight', label: 'Add weight', icon: Scale, onPress: onAddWeight },
    { key: 'progress', label: 'View progress', icon: ChartNoAxesCombined, onPress: onViewProgress },
  ];
  return (
    <View style={styles.grid} testID="quick-actions">
      {actions.map((a) => (
        <PressableScale
          key={a.key}
          onPress={a.onPress}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          testID={`quick-${a.key}`}
          style={[styles.tile, columns === 4 ? styles.quarter : styles.half]}
        >
          <View style={styles.icon}>
            <Icon icon={a.icon} size={20} color="primary" />
          </View>
          <Text variant="label.md" align="center" numberOfLines={2}>
            {a.label}
          </Text>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: space[3],
  },
  tile: {
    alignItems: 'center',
    gap: space[2],
    paddingVertical: space[4],
    paddingHorizontal: space[1],
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    minHeight: 96,
  },
  quarter: { width: '23%' },
  half: { width: '48.5%' },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
