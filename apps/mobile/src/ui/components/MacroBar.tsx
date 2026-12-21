import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Text } from '../primitives/Text';
import { clampProgress } from './ProgressRing';

export interface MacroBarProps {
  label: string;
  consumed: number;
  target: number;
  color: string;
  unit?: string;
  testID?: string;
}

export function MacroBar({ label, consumed, target, color, unit = 'g', testID }: MacroBarProps) {
  const ratio = target > 0 ? clampProgress(consumed / target) : 0;
  const c = Math.round(consumed);
  const t = Math.round(target);
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${label}: ${c} of ${t} ${unit === 'g' ? 'grams' : unit}`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      style={styles.root}
    >
      <View style={styles.labels}>
        <View style={styles.name}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text variant="label.md" color="textSecondary">
            {label}
          </Text>
        </View>
        <Text variant="numeric.md" style={styles.value}>
          {c}
          <Text variant="body.sm" color="textMuted">
            {` / ${t}${unit}`}
          </Text>
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[2] },
  labels: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  dot: { width: 8, height: 8, borderRadius: radius.full },
  value: { fontSize: 14 },
  track: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.full },
});
