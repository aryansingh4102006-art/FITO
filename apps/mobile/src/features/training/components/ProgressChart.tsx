import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { colors, space } from '@/theme';
import { Text } from '@/ui';
import { formatDay } from '../hooks';

export interface ChartPoint {
  localDate: string;
  value: number;
}

/** A compact line chart of one metric across sessions (oldest left). Always labelled. */
export function ProgressChart({
  points,
  label,
  format,
  testID = 'progress-chart',
}: {
  points: ChartPoint[];
  label: string;
  format: (value: number) => string;
  testID?: string;
}) {
  const width = 320;
  const height = 140;
  const pad = 10;
  if (points.length < 2)
    return (
      <Text variant="body.sm" color="textSecondary" testID={`${testID}-few`}>
        Log this exercise twice to see your {label.toLowerCase()} trend.
      </Text>
    );
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const xy = points.map((p, i) => ({
    x: pad + (i / (points.length - 1)) * (width - pad * 2),
    y: pad + (1 - (p.value - min) / span) * (height - pad * 2),
  }));
  const first = points[0];
  const last = points.at(-1);
  const change = last && first ? last.value - first.value : 0;

  return (
    <View
      style={styles.root}
      testID={testID}
      accessible
      accessibilityLabel={`${label}: from ${format(first?.value ?? 0)} to ${format(last?.value ?? 0)} over ${points.length} sessions`}
    >
      <View style={styles.legend}>
        <Text variant="label.sm" color="textMuted">
          {label}
        </Text>
        <Text variant="label.md" color={change >= 0 ? 'primary' : 'warning'}>
          {change >= 0 ? '+' : '−'}
          {format(Math.abs(change))}
        </Text>
      </View>
      <Svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        <Line
          x1={pad}
          y1={height - pad}
          x2={width - pad}
          y2={height - pad}
          stroke={colors.border}
          strokeWidth={1}
        />
        <Polyline
          points={xy.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={colors.primary}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {xy.map((p, i) => (
          <Circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={i === xy.length - 1 ? 4.5 : 3}
            fill={i === xy.length - 1 ? colors.primary : colors.card}
            stroke={colors.primary}
            strokeWidth={2}
          />
        ))}
      </Svg>
      <View style={styles.axis}>
        <Text variant="body.sm" color="textMuted">
          {first ? `${formatDay(first.localDate)} · ${format(first.value)}` : ''}
        </Text>
        <Text variant="body.sm" color="textMuted">
          {last ? `${formatDay(last.localDate)} · ${format(last.value)}` : ''}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[2] },
  legend: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
