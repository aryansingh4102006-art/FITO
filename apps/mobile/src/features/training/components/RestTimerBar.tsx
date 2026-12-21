import { Timer } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Icon, PressableScale, Text } from '@/ui';
import { formatClock } from '../hooks';

export interface RestTimerBarProps {
  remainingSec: number;
  totalSec: number;
  onAdjust: (bySec: number) => void;
  onSkip: () => void;
}

/** The rest countdown pinned above the bottom of the workout screen. */
export function RestTimerBar({ remainingSec, totalSec, onAdjust, onSkip }: RestTimerBarProps) {
  const progress = totalSec > 0 ? Math.min(1, Math.max(0, remainingSec / totalSec)) : 0;
  return (
    <View
      style={styles.bar}
      testID="rest-timer"
      accessibilityRole="timer"
      accessibilityLabel={`Rest, ${formatClock(remainingSec)} left`}
      accessibilityLiveRegion="polite"
    >
      <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      <View style={styles.row}>
        <Icon icon={Timer} size={20} color="primary" />
        <View style={styles.flex}>
          <Text variant="label.sm" color="textSecondary">
            Rest
          </Text>
          <Text variant="heading.md" testID="rest-remaining">
            {formatClock(remainingSec)}
          </Text>
        </View>
        <Pill
          label="−15"
          onPress={() => onAdjust(-15)}
          testID="rest-minus"
          a11y="Fifteen seconds less"
        />
        <Pill
          label="+15"
          onPress={() => onAdjust(15)}
          testID="rest-plus"
          a11y="Fifteen seconds more"
        />
        <Pill label="Skip" onPress={onSkip} testID="rest-skip" primary a11y="Skip rest" />
      </View>
    </View>
  );
}

function Pill({
  label,
  onPress,
  testID,
  primary,
  a11y,
}: {
  label: string;
  onPress: () => void;
  testID: string;
  primary?: boolean;
  a11y: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={a11y}
      style={[styles.pill, primary && styles.pillPrimary]}
      testID={testID}
    >
      <Text variant="label.md" color={primary ? 'onPrimary' : 'textPrimary'}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  bar: {
    overflow: 'hidden',
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.primaryTint },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3] },
  flex: { flex: 1 },
  pill: {
    minWidth: 48,
    height: 40,
    paddingHorizontal: space[3],
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
});
