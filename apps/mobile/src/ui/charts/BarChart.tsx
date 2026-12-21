/**
 * A bar chart for counts and totals over time (workouts per week, calories per day). Bars grow
 * in on the UI thread (instantly with "reduce motion"); tap one to read it in the header. An
 * optional dashed target line marks a goal. Empty bars stay visible as a faint stub, so a missed
 * week reads as missed rather than as missing data.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { colors, motion, radius, space } from '@/theme';
import { Text } from '../primitives/Text';
import { compactNumber } from './LineChart';
import { valueDomain } from './geometry';

export interface Bar {
  key: string;
  /** Short axis label, e.g. "M" or "Dec". */
  label: string;
  /** Full description for the header and screen readers, e.g. "Week of 7 Dec". */
  title: string;
  value: number;
}

export interface BarChartProps {
  bars: readonly Bar[];
  target?: { value: number; label: string };
  height?: number;
  color?: string;
  formatValue: (value: number) => string;
  accessibilityLabel: string;
  testID?: string;
}

const STUB = 3;

export function BarChart({
  bars,
  target,
  height = 150,
  color = colors.primary,
  formatValue,
  accessibilityLabel,
  testID = 'bar-chart',
}: BarChartProps) {
  const reduceMotion = useReducedMotion();
  const [selected, setSelected] = useState<number | null>(null);
  const domain = useMemo(
    () =>
      valueDomain(
        bars.map((b) => b.value),
        { zero: true, include: target ? [target.value] : [], ticks: 3 },
      ),
    [bars, target],
  );
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const dataKey = bars.map((b) => `${b.key}=${b.value}`).join('|');
  useEffect(() => {
    if (reduceMotion) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(
      withTiming(1, { duration: motion.slow + 200, easing: Easing.bezier(0.2, 0, 0, 1) }),
    );
  }, [dataKey, reduceMotion, progress]);

  const shownIndex = selected !== null && selected < bars.length ? selected : bars.length - 1;
  const shown = bars[shownIndex];
  const labelEvery = bars.length > 14 ? Math.ceil(bars.length / 7) : bars.length > 8 ? 2 : 1;
  const y = (v: number) => (domain.max === 0 ? 0 : (v / domain.max) * height);

  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.header}>
        <Text variant="heading.md" testID={`${testID}-value`}>
          {shown ? formatValue(shown.value) : '—'}
        </Text>
        <Text variant="body.sm" color="textMuted">
          {shown?.title ?? ''}
        </Text>
      </View>
      <View
        style={[styles.plot, { height }]}
        accessibilityLabel={accessibilityLabel}
        accessible={false}
      >
        {domain.ticks.slice(1).map((t) => (
          <View key={t} style={[styles.grid, { bottom: y(t) }]} pointerEvents="none">
            <Text variant="body.sm" color="textMuted" style={styles.tick}>
              {compactNumber(t)}
            </Text>
          </View>
        ))}
        {target ? (
          <View
            style={[styles.target, { bottom: y(target.value) }]}
            pointerEvents="none"
            testID={`${testID}-target`}
          />
        ) : null}
        <View style={styles.bars}>
          {bars.map((bar, i) => (
            <Pressable
              key={bar.key}
              style={styles.column}
              onPress={() => setSelected(i)}
              accessibilityRole="button"
              accessibilityLabel={`${bar.title}: ${formatValue(bar.value)}`}
              accessibilityState={{ selected: i === shownIndex }}
              testID={`${testID}-bar-${i}`}
            >
              <BarFill
                progress={progress}
                height={Math.max(STUB, y(bar.value))}
                color={bar.value > 0 ? color : colors.border}
                active={i === shownIndex}
              />
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.labels}>
        {bars.map((bar, i) => (
          <Text
            key={bar.key}
            variant="body.sm"
            color={i === shownIndex ? 'textPrimary' : 'textMuted'}
            style={styles.label}
            numberOfLines={1}
          >
            {i % labelEvery === (bars.length - 1) % labelEvery ? bar.label : ''}
          </Text>
        ))}
      </View>
      {target ? (
        <View style={styles.legend}>
          <View style={styles.legendLine} />
          <Text variant="body.sm" color="textSecondary">
            {target.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function BarFill({
  progress,
  height,
  color,
  active,
}: {
  progress: SharedValue<number>;
  height: number;
  color: string;
  active: boolean;
}) {
  const style = useAnimatedStyle(() => ({ height: Math.max(STUB, height * progress.get()) }));
  return (
    <Animated.View
      style={[styles.bar, { backgroundColor: color, opacity: active ? 1 : 0.55 }, style]}
    />
  );
}

const styles = StyleSheet.create({
  root: { gap: space[3] },
  header: { gap: 2 },
  plot: { position: 'relative', paddingRight: 34 },
  grid: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tick: { position: 'absolute', right: 0, top: -8, width: 30, textAlign: 'right' },
  target: {
    position: 'absolute',
    left: 0,
    right: 34,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.secondary,
  },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  column: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: radius.sm / 2, borderTopRightRadius: radius.sm / 2 },
  labels: { flexDirection: 'row', gap: 3, paddingRight: 34 },
  label: { flex: 1, textAlign: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  legendLine: {
    width: 14,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.secondary,
  },
});
