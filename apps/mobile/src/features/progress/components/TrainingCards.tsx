import {
  KG_PER_LB,
  type StrengthProgress,
  type TrainingBucket,
  type TrainingProgress,
} from '@fito/shared';
import { ChevronRight, Dumbbell, Flame, TrendingDown, TrendingUp } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import {
  BarChart,
  Badge,
  Card,
  Chip,
  EmptyState,
  Icon,
  ProgressRing,
  SegmentedControl,
  Sparkline,
  Text,
  type Bar,
} from '@/ui';
import {
  dayLabel,
  formatMass,
  formatVolume,
  hoursLabel,
  monthLabel,
  monthTitle,
  type BodyUnits,
} from '../format';

type Period = 'week' | 'month';
type Metric = 'days' | 'volume' | 'time';

const PERIODS: readonly { value: Period; label: string }[] = [
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];
const METRICS: readonly { value: Metric; label: string }[] = [
  { value: 'days', label: 'Workouts' },
  { value: 'volume', label: 'Volume' },
  { value: 'time', label: 'Time' },
];

/** The last 12 weeks or all 12 months, as bars of the chosen metric. */
export function trainingBars(progress: TrainingProgress, period: Period, metric: Metric): Bar[] {
  const buckets: TrainingBucket[] = period === 'week' ? progress.weeks.slice(-12) : progress.months;
  return buckets.map((b) => ({
    key: b.start,
    label:
      period === 'week'
        ? `${Number(b.start.slice(8))}/${Number(b.start.slice(5, 7))}`
        : monthLabel(b.start),
    title: period === 'week' ? `Week of ${dayLabel(b.start)}` : monthTitle(b.start),
    value:
      metric === 'days'
        ? period === 'week'
          ? b.activeDays
          : b.sessions
        : metric === 'volume'
          ? b.volumeKg
          : Math.round(b.durationSec / 60),
  }));
}

export function TrainingCard({
  progress,
  units,
  onStartTraining,
}: {
  progress: TrainingProgress;
  units: BodyUnits;
  onStartTraining: () => void;
}) {
  const [period, setPeriod] = useState<Period>('week');
  const [metric, setMetric] = useState<Metric>('days');
  if (progress.totals.sessions === 0)
    return (
      <EmptyState
        icon={Dumbbell}
        title="No workouts yet"
        message="Finish a workout in Train and your frequency, volume and consistency appear here."
        testID="training-empty"
        action={
          <Chip
            label="Go to Train"
            selected={false}
            onPress={onStartTraining}
            testID="training-go"
          />
        }
      />
    );

  const bars = trainingBars(progress, period, metric);
  const toLb = units.mass === 'lb' ? 1 / KG_PER_LB : 1;
  const bars2 =
    metric === 'volume' ? bars.map((b) => ({ ...b, value: Math.round(b.value * toLb) })) : bars;
  const format = (v: number) =>
    metric === 'days'
      ? period === 'week'
        ? `${v} ${v === 1 ? 'day' : 'days'}`
        : `${v} ${v === 1 ? 'workout' : 'workouts'}`
      : metric === 'volume'
        ? `${formatInteger(v)} ${units.mass}`
        : hoursLabel(v * 60);
  const target =
    metric === 'days' && period === 'week' && progress.weeklyTarget
      ? { value: progress.weeklyTarget, label: `Your goal: ${progress.weeklyTarget} days a week` }
      : undefined;
  const c = progress.consistency;

  return (
    <>
      <Card testID="training-card">
        <SegmentedControl
          options={PERIODS}
          value={period}
          onChange={setPeriod}
          accessibilityLabel="Training period"
          testID="training-period"
        />
        <View style={styles.chips}>
          {METRICS.map((m) => (
            <Chip
              key={m.value}
              label={m.value === 'days' && period === 'week' ? 'Days trained' : m.label}
              selected={metric === m.value}
              onPress={() => setMetric(m.value)}
              testID={`training-metric-${m.value}`}
            />
          ))}
        </View>
        <BarChart
          bars={bars2}
          target={target}
          formatValue={format}
          accessibilityLabel="Training frequency chart"
          testID="training-chart"
        />
      </Card>

      <Card testID="consistency-card">
        <View style={styles.row}>
          <ProgressRing
            progress={c.pct / 100}
            size={84}
            strokeWidth={8}
            accessibilityLabel={`Consistency ${c.pct} percent`}
          >
            <Text variant="heading.sm">{c.pct}%</Text>
          </ProgressRing>
          <View style={styles.flex}>
            <Text variant="heading.sm">Consistency</Text>
            <Text variant="body.sm" color="textSecondary" testID="consistency-text">
              {progress.weeklyTarget
                ? `${c.weeksOnTarget} of the last ${c.weeks} weeks hit your ${progress.weeklyTarget}-day goal.`
                : `You trained in ${c.weeksTrained} of the last ${c.weeks} weeks.`}
            </Text>
            <View style={styles.badges}>
              <Badge tone="primary" icon={Flame} label={`${progress.streakWeeks} week streak`} />
              <Badge tone="neutral" label={`Best ${progress.bestStreakWeeks}`} />
            </View>
          </View>
        </View>
        <View style={styles.totals}>
          <Total label="Workouts" value={String(progress.totals.sessions)} />
          <Total label="Volume" value={formatVolume(progress.totals.volumeKg, units)} />
          <Total label="Time" value={hoursLabel(progress.totals.durationSec)} />
        </View>
      </Card>

      {progress.muscleSets.length > 0 ? (
        <Card testID="muscle-card">
          <Text variant="heading.sm">Muscle focus</Text>
          <Text variant="body.sm" color="textSecondary">
            Working sets in the last 4 weeks
          </Text>
          <View style={styles.muscles}>
            {progress.muscleSets.slice(0, 6).map((m) => {
              const max = progress.muscleSets[0]?.sets ?? 1;
              return (
                <View
                  key={m.muscle}
                  style={styles.muscle}
                  accessible
                  accessibilityLabel={`${m.label}: ${m.sets} sets`}
                >
                  <Text variant="body.md" style={styles.muscleLabel} numberOfLines={1}>
                    {m.label}
                  </Text>
                  <View style={styles.muscleTrack}>
                    <View style={[styles.muscleFill, { width: `${(m.sets / max) * 100}%` }]} />
                  </View>
                  <Text variant="numeric.md" style={styles.muscleValue}>
                    {m.sets}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}
    </>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.total} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="label.sm" color="textMuted">
        {label}
      </Text>
      <Text variant="numeric.md" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

// Strength --------------------------------------------------------------------------------------

export function strengthValue(e: StrengthProgress['exercises'][number], units: BodyUnits): string {
  if (e.tracking === 'reps') return e.bestReps ? `${e.bestReps} reps` : '—';
  return e.bestE1rmKg ? formatMass(e.bestE1rmKg, units) : '—';
}

export function StrengthRow({
  exercise,
  units,
  onPress,
}: {
  exercise: StrengthProgress['exercises'][number];
  units: BodyUnits;
  onPress: () => void;
}) {
  const up = (exercise.changePct ?? 0) >= 0;
  return (
    <Card
      onPress={onPress}
      testID={`strength-${exercise.exerciseId}`}
      accessibilityLabel={`${exercise.name}: best ${exercise.tracking === 'reps' ? 'reps' : 'estimated one rep max'} ${strengthValue(exercise, units)}${exercise.changePct !== null ? `, ${exercise.changePct} percent over the last ${exercise.trend.length} sessions` : ''}`}
    >
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text variant="label.md" numberOfLines={1}>
            {exercise.name}
          </Text>
          <Text variant="body.sm" color="textMuted">
            {exercise.muscle} · {exercise.sessions}{' '}
            {exercise.sessions === 1 ? 'session' : 'sessions'}
          </Text>
        </View>
        <Sparkline values={exercise.trend.map((p) => p.value)} />
        <View style={styles.strengthValue}>
          <Text variant="numeric.md" color="primary">
            {strengthValue(exercise, units)}
          </Text>
          {exercise.changePct !== null ? (
            <View style={styles.change}>
              <Icon
                icon={up ? TrendingUp : TrendingDown}
                size={16}
                color={up ? 'primary' : 'warning'}
              />
              <Text variant="body.sm" color={up ? 'primary' : 'warning'}>
                {up ? '+' : '−'}
                {Math.abs(exercise.changePct)}%
              </Text>
            </View>
          ) : (
            <Text variant="body.sm" color="textMuted">
              {exercise.tracking === 'reps' ? 'best' : 'est. 1RM'}
            </Text>
          )}
        </View>
        <Icon icon={ChevronRight} size={18} color="textMuted" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginVertical: space[4] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[2] },
  totals: {
    flexDirection: 'row',
    marginTop: space[4],
    paddingTop: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  total: { flex: 1, gap: 2 },
  muscles: { gap: space[3], marginTop: space[4] },
  muscle: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  muscleLabel: { width: 92 },
  muscleTrack: { flex: 1, height: 8, borderRadius: radius.full, backgroundColor: colors.border },
  muscleFill: { height: 8, borderRadius: radius.full, backgroundColor: colors.secondary },
  muscleValue: { width: 32, textAlign: 'right' },
  strengthValue: { alignItems: 'flex-end', minWidth: 72 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
