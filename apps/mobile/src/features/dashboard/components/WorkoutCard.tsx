import { KG_PER_LB } from '@fito/shared';
import { CalendarPlus, CheckCircle2, Clock, Dumbbell, Play, Timer } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { Badge, Button, Card, Icon, Text } from '@/ui';
import { durationLabel, type WorkoutStatus } from '../home-model';

export interface WorkoutCardProps {
  status: WorkoutStatus;
  /** Sessions this week and the profile's weekly target. */
  week: { sessions: number; target: number | null };
  weightUnit: 'kg' | 'lb';
  /** Starts today's plan day (or resumes the running workout). */
  onStart: () => void;
  /** Starts an empty workout when there is no plan. */
  onStartEmpty: () => void;
  onOpenPlans: () => void;
  onOpenTraining: () => void;
  /** True while the plan's exercises load before a start. */
  starting?: boolean;
}

export function WorkoutCard({
  status,
  week,
  weightUnit,
  onStart,
  onStartEmpty,
  onOpenPlans,
  onOpenTraining,
  starting = false,
}: WorkoutCardProps) {
  const weekLine =
    week.target !== null
      ? `${week.sessions} of ${week.target} workouts this week`
      : `${week.sessions} ${week.sessions === 1 ? 'workout' : 'workouts'} this week`;

  return (
    <Card testID="workout-card" variant={status.kind === 'in_progress' ? 'accent' : 'default'}>
      <View style={styles.head}>
        <Text variant="label.sm" color="textMuted">
          {"Today's workout"}
        </Text>
        <StatusBadge status={status} />
      </View>

      {status.kind === 'in_progress' ? (
        <>
          <Text variant="heading.lg" numberOfLines={1} style={styles.title}>
            {status.name}
          </Text>
          <Text variant="body.md" color="textSecondary">
            Your workout is still running. Pick up where you left off.
          </Text>
          <View style={styles.cta}>
            <Button
              label="Resume workout"
              leftIcon={Timer}
              size="lg"
              onPress={onStart}
              testID="workout-resume"
            />
          </View>
        </>
      ) : status.kind === 'done' ? (
        <>
          <View style={styles.doneRow}>
            <View style={styles.doneIcon}>
              <Icon icon={CheckCircle2} size={24} color="onPrimary" />
            </View>
            <View style={styles.flex}>
              <Text variant="heading.md" numberOfLines={1}>
                {status.name}
              </Text>
              <Text variant="body.sm" color="textSecondary" testID="workout-done-stats">
                {[
                  durationLabel(status.durationSec),
                  `${status.sets} sets`,
                  status.volumeKg > 0
                    ? `${formatInteger(Math.round(weightUnit === 'lb' ? status.volumeKg / KG_PER_LB : status.volumeKg))} ${weightUnit}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </View>
          {status.next ? (
            <Text variant="body.sm" color="textSecondary" style={styles.title}>
              {`Next up: ${status.next.name}`}
            </Text>
          ) : null}
          <View style={styles.cta}>
            <Button
              label="See your training"
              variant="secondary"
              onPress={onOpenTraining}
              testID="workout-open-training"
            />
          </View>
        </>
      ) : status.kind === 'planned' ? (
        <>
          <Text variant="heading.lg" numberOfLines={1} style={styles.title} testID="workout-name">
            {status.day.name}
          </Text>
          <Text variant="body.sm" color="textMuted" numberOfLines={1}>
            {status.planName}
          </Text>
          {status.day.muscles.length > 0 ? (
            <View style={styles.chips}>
              {status.day.muscles.map((m) => (
                <View key={m} style={styles.chip}>
                  <Text variant="label.sm" color="textSecondary">
                    {m}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.meta}>
            <Meta icon={Dumbbell} label={`${status.day.exerciseCount} exercises`} />
            <Meta icon={Clock} label={`~${status.day.estimatedMinutes} min`} />
          </View>
          <View style={styles.cta}>
            <Button
              label="Start workout"
              leftIcon={Play}
              size="lg"
              loading={starting}
              onPress={onStart}
              testID="workout-start"
            />
          </View>
        </>
      ) : (
        <>
          <Text variant="heading.md" style={styles.title}>
            No plan for today
          </Text>
          <Text variant="body.md" color="textSecondary">
            Pick a programme for guided sessions, or log a workout as you go.
          </Text>
          <View style={styles.buttons}>
            <View style={styles.flex}>
              <Button
                label="Start empty"
                leftIcon={Play}
                onPress={onStartEmpty}
                testID="workout-start-empty"
              />
            </View>
            <View style={styles.flex}>
              <Button
                label="Choose plan"
                variant="secondary"
                leftIcon={CalendarPlus}
                onPress={onOpenPlans}
                testID="workout-plans"
              />
            </View>
          </View>
        </>
      )}

      <Text variant="body.sm" color="textMuted" style={styles.week} testID="workout-week">
        {weekLine}
      </Text>
    </Card>
  );
}

function StatusBadge({ status }: { status: WorkoutStatus }) {
  if (status.kind === 'in_progress')
    return <Badge tone="primary" icon={Timer} label="In progress" testID="workout-status" />;
  if (status.kind === 'done')
    return <Badge tone="secondary" icon={CheckCircle2} label="Done" testID="workout-status" />;
  if (status.kind === 'planned') return <Badge label="Planned" testID="workout-status" />;
  return null;
}

function Meta({ icon, label }: { icon: typeof Clock; label: string }) {
  return (
    <View style={styles.metaItem}>
      <Icon icon={icon} size={16} color="textSecondary" />
      <Text variant="label.md" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { marginTop: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  chip: {
    paddingHorizontal: space[3],
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
  },
  meta: { flexDirection: 'row', gap: space[5], marginTop: space[3] },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  cta: { marginTop: space[4] },
  buttons: { flexDirection: 'row', gap: space[3], marginTop: space[4] },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: space[3] },
  doneIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  week: { marginTop: space[4] },
});
