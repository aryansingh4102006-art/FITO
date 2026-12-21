import {
  BODY_SITE_LABELS,
  BODY_SITES,
  addLocalDays,
  changeOver,
  groupSeries,
  since,
  trailingAverage,
  type BodyProgress,
  type DatedValue,
  type Grouping,
  type WeightGoalProgress,
} from '@fito/shared';
import { Check, Flag, Plus, Ruler, Scale, Target } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  LineChart,
  ProgressRing,
  SegmentedControl,
  Text,
} from '@/ui';
import {
  dayLabel,
  formatLength,
  formatLengthDelta,
  formatMass,
  formatMassDelta,
  massFromKg,
  type BodyUnits,
} from '../format';

// Goal ------------------------------------------------------------------------------------------

export function GoalCard({
  goal,
  hasWeight,
  units,
  onOpenGoal,
}: {
  goal: WeightGoalProgress | null;
  hasWeight: boolean;
  units: BodyUnits;
  onOpenGoal: () => void;
}) {
  if (!goal)
    return (
      <Card onPress={onOpenGoal} testID="goal-card-empty" accessibilityLabel="Set a weight goal">
        <View style={styles.row}>
          <View style={styles.iconWrap}>
            <Icon icon={Target} size={24} color="primary" />
          </View>
          <View style={styles.flex}>
            <Text variant="heading.sm">Set a weight goal</Text>
            <Text variant="body.sm" color="textSecondary">
              {hasWeight
                ? 'Pick a target and FITO marks each quarter of the way there.'
                : 'Log your weight first, then choose where you want to be.'}
            </Text>
          </View>
        </View>
      </Card>
    );

  const reached = goal.reachedOn !== null;
  return (
    <Card variant="accent" onPress={onOpenGoal} testID="goal-card" accessibilityLabel="Weight goal">
      <View style={styles.row}>
        <ProgressRing
          progress={goal.progressPct / 100}
          size={92}
          strokeWidth={9}
          gradient
          accessibilityLabel={`Weight goal ${Math.round(goal.progressPct)} percent complete`}
        >
          <Text variant="heading.sm">{Math.round(goal.progressPct)}%</Text>
        </ProgressRing>
        <View style={styles.flex}>
          <Text variant="label.sm" color="textMuted">
            {goal.direction === 'lose' ? 'Weight-loss goal' : 'Weight-gain goal'}
          </Text>
          <Text variant="heading.md" testID="goal-target">
            {formatMass(goal.targetKg, units)}
          </Text>
          <Text variant="body.sm" color="textSecondary">
            {reached
              ? `Reached on ${dayLabel(goal.reachedOn ?? '')}`
              : `${formatMass(goal.remainingKg, units)} to go · from ${formatMass(goal.startKg, units)}`}
          </Text>
        </View>
      </View>
      <MilestoneTrack goal={goal} units={units} />
    </Card>
  );
}

export function MilestoneTrack({ goal, units }: { goal: WeightGoalProgress; units: BodyUnits }) {
  return (
    <View style={styles.track} testID="milestones">
      <View style={styles.trackLine}>
        <View style={[styles.trackFill, { width: `${goal.progressPct}%` }]} />
      </View>
      <View style={styles.milestones}>
        {goal.milestones.map((m) => {
          const done = m.reachedOn !== null;
          return (
            <View
              key={m.pct}
              style={styles.milestone}
              accessible
              accessibilityLabel={`${m.pct} percent milestone, ${formatMass(m.weightKg, units)}, ${done ? `reached ${dayLabel(m.reachedOn ?? '')}` : 'not reached yet'}`}
            >
              <View style={[styles.dot, done ? styles.dotDone : null]}>
                {done ? (
                  <Icon icon={m.pct === 100 ? Flag : Check} size={16} color="onPrimary" />
                ) : null}
              </View>
              <Text variant="label.md" color={done ? 'textPrimary' : 'textMuted'}>
                {formatMass(m.weightKg, units)}
              </Text>
              <Text variant="body.sm" color="textMuted">
                {done ? dayLabel(m.reachedOn ?? '') : `${m.pct}%`}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// Weight ----------------------------------------------------------------------------------------

const GROUPINGS: readonly { value: Grouping; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];

/** The chart's window for each view: 90 days of entries, a year of weeks, all months. */
export function weightSeriesFor(points: readonly DatedValue[], grouping: Grouping, today: string) {
  if (grouping === 'day') return since(points, addLocalDays(today, -89));
  if (grouping === 'week') return groupSeries(since(points, addLocalDays(today, -364)), 'week');
  return groupSeries(points, 'month');
}

const toUnits = (points: readonly DatedValue[], units: BodyUnits) =>
  points.map((p) => ({ localDate: p.localDate, value: massFromKg(p.value, units) }));

export function WeightCard({
  body,
  units,
  onLog,
}: {
  body: BodyProgress;
  units: BodyUnits;
  onLog: () => void;
}) {
  const [grouping, setGrouping] = useState<Grouping>('day');
  const points = body.weight;
  if (points.length === 0)
    return (
      <EmptyState
        icon={Scale}
        title="No weigh-ins yet"
        message="Log your weight to see your trend by day, week and month."
        testID="weight-empty"
        action={<Button label="Log weight" leftIcon={Plus} onPress={onLog} />}
      />
    );

  const series = weightSeriesFor(points, grouping, body.localDate);
  const shown = series.length > 0 ? series : points.slice(-1);
  const week = changeOver(points, 7);
  const month = changeOver(points, 30);
  const latest = points.at(-1);
  const favourable = (delta: number) =>
    body.goal ? (body.goal.direction === 'lose' ? delta < 0 : delta > 0) : null;
  const unit = units.mass;

  return (
    <Card testID="weight-card">
      <SegmentedControl
        options={GROUPINGS}
        value={grouping}
        onChange={setGrouping}
        accessibilityLabel="Weight chart view"
        testID="weight-grouping"
      />
      <View style={styles.top}>
        <LineChart
          series={{
            points: toUnits(shown, units),
            label: grouping === 'day' ? 'Weigh-ins' : 'Average',
          }}
          overlay={
            grouping === 'day' && shown.length > 2
              ? {
                  points: toUnits(trailingAverage(shown, 7), units),
                  label: '7-day average',
                  color: colors.textSecondary,
                }
              : undefined
          }
          target={
            body.goal ? { value: massFromKg(body.goal.targetKg, units), label: 'Goal' } : undefined
          }
          formatValue={(v) => `${v} ${unit}`}
          formatDate={(d) =>
            grouping === 'month' ? (dayLabel(d).split(' ')[1] ?? d) : dayLabel(d)
          }
          accessibilityLabel={`Body weight, ${GROUPINGS.find((g) => g.value === grouping)?.label.toLowerCase()}`}
          testID="weight-chart"
        />
      </View>
      <View style={styles.stats}>
        <Stat label="Current" value={latest ? formatMass(latest.value, units) : '—'} />
        <Stat
          label="7 days"
          value={week ? formatMassDelta(week.delta, units) : '—'}
          good={week ? favourable(week.delta) : null}
        />
        <Stat
          label="30 days"
          value={month ? formatMassDelta(month.delta, units) : '—'}
          good={month ? favourable(month.delta) : null}
        />
      </View>
    </Card>
  );
}

function Stat({
  label,
  value,
  good = null,
}: {
  label: string;
  value: string;
  good?: boolean | null;
}) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="label.sm" color="textMuted">
        {label}
      </Text>
      <Text
        variant="numeric.md"
        color={good === null ? 'textPrimary' : good ? 'primary' : 'warning'}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

// Measurements ----------------------------------------------------------------------------------

export function MeasurementsCard({
  body,
  units,
  onOpen,
  onLog,
}: {
  body: BodyProgress;
  units: BodyUnits;
  onOpen: () => void;
  onLog: () => void;
}) {
  const any = BODY_SITES.some((s) => body.measurements[s].length > 0) || body.bodyFatPct.length > 0;
  if (!any)
    return (
      <Card testID="measurements-empty">
        <View style={styles.row}>
          <View style={styles.iconWrap}>
            <Icon icon={Ruler} size={24} color="primary" />
          </View>
          <View style={styles.flex}>
            <Text variant="heading.sm">Track your measurements</Text>
            <Text variant="body.sm" color="textSecondary">
              Chest, waist, hips, arms, thighs and calves often change before the scale does.
            </Text>
          </View>
        </View>
        <View style={styles.top}>
          <Button label="Add measurements" variant="secondary" leftIcon={Plus} onPress={onLog} />
        </View>
      </Card>
    );

  const bodyFat = body.bodyFatPct;
  return (
    <Card onPress={onOpen} testID="measurements-card" accessibilityLabel="Body measurements">
      <View style={styles.grid}>
        {BODY_SITES.map((site) => {
          const points = body.measurements[site];
          const latest = points.at(-1);
          const change = changeOver(points, 3650);
          return (
            <View key={site} style={styles.tile} testID={`measure-${site}`}>
              <Text variant="label.sm" color="textMuted">
                {BODY_SITE_LABELS[site]}
              </Text>
              <Text variant="numeric.md">{latest ? formatLength(latest.value, units) : '—'}</Text>
              <Text variant="body.sm" color="textMuted" numberOfLines={1}>
                {change
                  ? `${formatLengthDelta(change.delta, units)} since ${dayLabel(change.from.localDate)}`
                  : latest
                    ? dayLabel(latest.localDate)
                    : 'Not logged'}
              </Text>
            </View>
          );
        })}
      </View>
      {bodyFat.length > 0 ? (
        <View style={styles.top}>
          <Badge
            tone="secondary"
            label={`Body fat ${bodyFat.at(-1)?.value ?? ''}% · ${dayLabel(bodyFat.at(-1)?.localDate ?? '')}`}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  top: { marginTop: space[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { marginTop: space[5], gap: space[3] },
  trackLine: {
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.border,
    marginHorizontal: space[4],
  },
  trackFill: { height: 4, borderRadius: radius.full, backgroundColor: colors.primary },
  milestones: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -space[5] - 2 },
  milestone: { flex: 1, alignItems: 'center', gap: 2 },
  dot: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[1],
  },
  dotDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  stats: {
    flexDirection: 'row',
    marginTop: space[4],
    paddingTop: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  stat: { flex: 1, gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space[4] },
  tile: { width: '50%', gap: 2, paddingRight: space[2] },
});
