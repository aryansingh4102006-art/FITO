import { Minus, TrendingDown, TrendingUp } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space, type ColorToken } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export interface StatDelta {
  label: string;
  direction: 'up' | 'down' | 'flat';
  /** Whether this direction is good for the user's goal. Omit when unknown: the delta is shown neutrally. */
  favorable?: boolean;
}

export interface StatTileProps {
  label: string;
  value: string;
  unit?: string;
  icon?: IconComponent;
  delta?: StatDelta;
  testID?: string;
}

const DELTA_ICON = { up: TrendingUp, down: TrendingDown, flat: Minus } as const;

export function StatTile({ label, value, unit, icon, delta, testID }: StatTileProps) {
  const deltaColor: ColorToken = delta
    ? delta.direction === 'flat' || delta.favorable === undefined
      ? 'textSecondary'
      : delta.favorable
        ? 'secondary'
        : 'warning'
    : 'textSecondary';

  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}${delta ? `, ${delta.label}` : ''}`}
      style={styles.tile}
    >
      <View style={styles.header}>
        {icon ? (
          <View style={styles.iconWrap}>
            <Icon icon={icon} size={16} color="primary" strokeWidth={2} />
          </View>
        ) : null}
        <Text variant="label.sm" color="textSecondary">
          {label}
        </Text>
      </View>
      <View style={styles.valueRow}>
        <Text variant="display.lg">{value}</Text>
        {unit ? (
          <Text variant="label.md" color="textSecondary" style={styles.unit}>
            {unit}
          </Text>
        ) : null}
      </View>
      {delta ? (
        <View style={styles.delta}>
          <Icon icon={DELTA_ICON[delta.direction]} size={16} color={deltaColor} strokeWidth={2} />
          <Text variant="body.sm" color={deltaColor}>
            {delta.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space[4],
    gap: space[2],
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[1] },
  unit: { marginBottom: 4 },
  delta: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
});
