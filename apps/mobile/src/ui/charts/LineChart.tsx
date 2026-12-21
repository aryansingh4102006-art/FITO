/**
 * An interactive line chart for a dated series (DESIGN_SYSTEM.md §Charts). Points are placed by
 * date, so irregular logging keeps true spacing. Drag across it to read any day; the header shows
 * the selected value (or the latest one). The line draws in on the UI thread; with "reduce
 * motion" it simply appears. TalkBack users step through points with swipe up / down.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { colors, motion, space } from '@/theme';
import { Text } from '../primitives/Text';
import {
  areaPath,
  monotonePath,
  nearestIndex,
  polylineLength,
  scale,
  valueDomain,
  type Point,
} from './geometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export interface DatedPoint {
  localDate: string;
  value: number;
}

export interface LineSeries {
  points: readonly DatedPoint[];
  label: string;
  color?: string;
}

export interface LineChartProps {
  /** The main, scrubbable series. */
  series: LineSeries;
  /** A secondary line drawn underneath (e.g. a 7-day average). */
  overlay?: LineSeries;
  /** A dashed horizontal reference (e.g. the goal weight). */
  target?: { value: number; label: string };
  height?: number;
  formatValue: (value: number) => string;
  /** Gridline labels; defaults to a compact number without unit. */
  formatTick?: (value: number) => string;
  formatDate: (localDate: string) => string;
  /** Describes the chart to screen readers before the selected value. */
  accessibilityLabel: string;
  testID?: string;
}

const PAD = { top: 12, bottom: 12, left: 4, right: 44 };

const dayNumber = (localDate: string) => {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

export function LineChart({
  series,
  overlay,
  target,
  height = 180,
  formatValue,
  formatTick = compactNumber,
  formatDate,
  accessibilityLabel,
  testID = 'line-chart',
}: LineChartProps) {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const color = series.color ?? colors.primary;
  const points = series.points;

  const geometry = useMemo(() => {
    const all = [...points, ...(overlay?.points ?? [])];
    const days = all.map((p) => dayNumber(p.localDate));
    const d0 = Math.min(...days);
    const d1 = Math.max(...days);
    const domain = valueDomain(
      all.map((p) => p.value),
      { include: target ? [target.value] : [] },
    );
    const plotW = Math.max(1, width - PAD.left - PAD.right);
    const toXY = (p: DatedPoint): Point => ({
      x:
        points.length === 1
          ? PAD.left + plotW / 2
          : scale(dayNumber(p.localDate), d0, d1, PAD.left, PAD.left + plotW),
      y: scale(p.value, domain.min, domain.max, height - PAD.bottom, PAD.top),
    });
    const main = points.map(toXY);
    const second = (overlay?.points ?? []).map(toXY);
    return {
      domain,
      main,
      second,
      y: (v: number) => scale(v, domain.min, domain.max, height - PAD.bottom, PAD.top),
      length: polylineLength(main) * 1.25 + 1,
    };
  }, [points, overlay?.points, target, width, height]);

  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const dataKey = `${points.length}:${points.at(-1)?.localDate ?? ''}:${points.at(-1)?.value ?? ''}:${width}`;
  useEffect(() => {
    if (reduceMotion || width === 0) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withTiming(1, { duration: motion.ring, easing: Easing.bezier(0.2, 0, 0, 1) }));
  }, [dataKey, reduceMotion, progress, width]);

  const length = geometry.length;
  const lineProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.get()) }));
  const areaProps = useAnimatedProps(() => ({ opacity: progress.get() }));

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const pick = (e: GestureResponderEvent) => {
    const index = nearestIndex(geometry.main, e.nativeEvent.locationX);
    if (index >= 0) setSelected(index);
  };

  const shownIndex = selected !== null && selected < points.length ? selected : points.length - 1;
  const shown = points[shownIndex];
  const shownXY = geometry.main[shownIndex];
  const announce = shown ? `${formatValue(shown.value)}, ${formatDate(shown.localDate)}` : '';

  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text variant="heading.md" testID={`${testID}-value`}>
            {shown ? formatValue(shown.value) : '—'}
          </Text>
          <Text variant="body.sm" color="textMuted">
            {shown ? `${selected === null ? 'Latest · ' : ''}${formatDate(shown.localDate)}` : ''}
          </Text>
        </View>
        <View style={styles.legend}>
          <Legend color={color} label={series.label} />
          {overlay && overlay.points.length > 1 ? (
            <Legend color={overlay.color ?? colors.textSecondary} label={overlay.label} />
          ) : null}
          {target ? <Legend color={colors.secondary} label={target.label} dashed /> : null}
        </View>
      </View>

      <View
        style={{ height }}
        onLayout={onLayout}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: announce }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const step = e.nativeEvent.actionName === 'increment' ? 1 : -1;
          setSelected(Math.min(points.length - 1, Math.max(0, shownIndex + step)));
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderTerminationRequest={() => true}
        testID={`${testID}-plot`}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id={`${testID}-fill`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {geometry.domain.ticks.map((t) => (
              <Line
                key={t}
                x1={PAD.left}
                x2={width - PAD.right + 6}
                y1={geometry.y(t)}
                y2={geometry.y(t)}
                stroke={colors.border}
                strokeWidth={1}
                strokeDasharray="3 5"
              />
            ))}
            {target ? (
              <Line
                x1={PAD.left}
                x2={width - PAD.right + 6}
                y1={geometry.y(target.value)}
                y2={geometry.y(target.value)}
                stroke={colors.secondary}
                strokeWidth={1.5}
                strokeDasharray="6 5"
              />
            ) : null}
            {geometry.main.length > 1 ? (
              <AnimatedPath
                d={areaPath(geometry.main, height - PAD.bottom)}
                fill={`url(#${testID}-fill)`}
                animatedProps={areaProps}
              />
            ) : null}
            {geometry.second.length > 1 ? (
              <Path
                d={monotonePath(geometry.second)}
                fill="none"
                stroke={overlay?.color ?? colors.textSecondary}
                strokeWidth={1.5}
                strokeOpacity={0.7}
              />
            ) : null}
            {geometry.main.length > 1 ? (
              <AnimatedPath
                d={monotonePath(geometry.main)}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={`${length} ${length}`}
                animatedProps={lineProps}
              />
            ) : null}
            {shownXY ? (
              <>
                {selected !== null ? (
                  <Line
                    x1={shownXY.x}
                    x2={shownXY.x}
                    y1={PAD.top}
                    y2={height - PAD.bottom}
                    stroke={colors.borderStrong}
                    strokeWidth={1}
                  />
                ) : null}
                <Circle cx={shownXY.x} cy={shownXY.y} r={9} fill={color} fillOpacity={0.18} />
                <Circle
                  cx={shownXY.x}
                  cy={shownXY.y}
                  r={4.5}
                  fill={colors.bg}
                  stroke={color}
                  strokeWidth={2.5}
                />
              </>
            ) : null}
          </Svg>
        ) : null}
        {width > 0
          ? geometry.domain.ticks.map((t) => (
              <Text
                key={t}
                variant="body.sm"
                color="textMuted"
                style={[styles.tick, { top: geometry.y(t) - 8 }]}
                numberOfLines={1}
              >
                {formatTick(t)}
              </Text>
            ))
          : null}
      </View>

      <View style={styles.axis}>
        <Text variant="body.sm" color="textMuted">
          {points[0] ? formatDate(points[0].localDate) : ''}
        </Text>
        <Text variant="body.sm" color="textMuted">
          {points.at(-1) ? formatDate(points.at(-1)?.localDate ?? '') : ''}
        </Text>
      </View>
    </View>
  );
}

/** 12 → "12", 82.5 → "82.5", 12400 → "12.4k". */
export function compactNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return `${Number((value / 1000).toFixed(abs >= 10_000 ? 0 : 1))}k`;
  return String(Number(value.toFixed(abs >= 100 ? 0 : 1)));
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.swatch,
          { backgroundColor: dashed ? colors.transparent : color, borderColor: color },
          dashed ? styles.swatchDashed : null,
        ]}
      />
      <Text variant="body.sm" color="textSecondary" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[3] },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  legend: { alignItems: 'flex-end', gap: space[1] },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  swatch: { width: 14, height: 3, borderRadius: 2, borderWidth: 0 },
  swatchDashed: { borderTopWidth: 2, borderStyle: 'dashed', height: 0 },
  tick: { position: 'absolute', right: 0, width: PAD.right - 6, textAlign: 'right' },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
