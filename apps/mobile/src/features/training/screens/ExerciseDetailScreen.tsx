import { EQUIPMENT_LABELS, getExercise, MUSCLE_LABELS, type ExerciseProgress } from '@fito/shared';
import { useFocusEffect } from 'expo-router';
import { Dumbbell, SearchX, Trophy } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/lib/auth/useSession';
import { formatInteger } from '@/lib/format';
import { trainingApi } from '@/lib/training/api';
import { keys, useQuery } from '@/lib/training/cache';
import { formatNumber, fromKg, type WeightUnit } from '@/lib/training/workout';
import { colors, radius, space } from '@/theme';
import { Badge, Card, EmptyState, Icon, Screen, SectionHeader, SegmentedControl, Text } from '@/ui';
import { ProgressChart } from '../components/ProgressChart';
import { ErrorCard, LoadingCard } from '../components/QueryStates';
import { StackHeader } from '../components/StackHeader';
import { formatDay, useWeightUnit } from '../hooks';

export interface ExerciseDetailScreenProps {
  exerciseId: string;
  onBack: () => void;
  onOpenWorkout: (sessionId: string) => void;
}

export function ExerciseDetailScreen({
  exerciseId,
  onBack,
  onOpenWorkout,
}: ExerciseDetailScreenProps) {
  const exercise = getExercise(exerciseId);
  const signedIn = useSession().status === 'signedIn';
  const unit = useWeightUnit();
  const progress = useQuery(
    keys.progress(exerciseId),
    () => trainingApi.exerciseProgress(exerciseId),
    {
      enabled: signedIn && !!exercise,
    },
  );
  const { reload } = progress;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (!exercise)
    return (
      <Screen testID="exercise-detail">
        <StackHeader title="Exercise" onBack={onBack} />
        <EmptyState
          icon={SearchX}
          title="Exercise not found"
          message="It may have been removed from the library."
        />
      </Screen>
    );

  return (
    <Screen testID="exercise-detail">
      <StackHeader
        eyebrow={MUSCLE_LABELS[exercise.primary]}
        title={exercise.name}
        onBack={onBack}
      />
      <View style={styles.badges}>
        <Badge
          tone="primary"
          label={exercise.mechanics === 'compound' ? 'Compound' : 'Isolation'}
        />
        {exercise.equipment.map((e) => (
          <Badge key={e} tone="neutral" label={EQUIPMENT_LABELS[e]} />
        ))}
        {exercise.tracking === 'reps' ? <Badge tone="neutral" label="Bodyweight" /> : null}
      </View>
      <Card>
        <Text variant="label.sm" color="textMuted">
          Muscles
        </Text>
        <Text variant="body.md" style={styles.top}>
          {MUSCLE_LABELS[exercise.primary]}
          {exercise.secondary.length ? (
            <Text variant="body.md" color="textSecondary">
              {` · also ${exercise.secondary.map((m) => MUSCLE_LABELS[m]).join(', ')}`}
            </Text>
          ) : null}
        </Text>
      </Card>

      <SectionHeader title="How to do it" />
      <Card testID="exercise-instructions">
        <View style={styles.steps}>
          {exercise.instructions.map((step, i) => (
            <View key={step} style={styles.step}>
              <View style={styles.stepNumber}>
                <Text variant="label.md" color="primary">
                  {i + 1}
                </Text>
              </View>
              <Text variant="body.md" style={styles.flex}>
                {step}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      <SectionHeader title="Your progress" />
      {!signedIn ? (
        <Card>
          <Text variant="body.md" color="textSecondary">
            Sign in to see your records and strength progress for this exercise.
          </Text>
        </Card>
      ) : progress.state.status === 'ready' ? (
        <ProgressSection
          progress={progress.state.data}
          unit={unit}
          bodyweight={exercise.tracking === 'reps'}
          onOpenWorkout={onOpenWorkout}
        />
      ) : progress.state.status === 'error' ? (
        <ErrorCard
          message={progress.state.message}
          offline={progress.state.offline}
          onRetry={() => void reload()}
          testID="progress-error"
        />
      ) : (
        <LoadingCard label="Loading your progress…" />
      )}
    </Screen>
  );
}

type Metric = 'e1rm' | 'weight' | 'volume' | 'reps';

function ProgressSection({
  progress,
  unit,
  bodyweight,
  onOpenWorkout,
}: {
  progress: ExerciseProgress;
  unit: WeightUnit;
  bodyweight: boolean;
  onOpenWorkout: (sessionId: string) => void;
}) {
  const [metric, setMetric] = useState<Metric>(bodyweight ? 'reps' : 'e1rm');
  const kg = (v: number) =>
    `${v >= 1000 ? formatInteger(Math.round(fromKg(v, unit))) : formatNumber(fromKg(v, unit))} ${unit}`;
  if (progress.points.length === 0)
    return (
      <EmptyState
        icon={Dumbbell}
        title="Not logged yet"
        message="Add this exercise to a workout. Your best sets, estimated 1RM and trend appear here."
        testID="progress-empty"
      />
    );

  const r = progress.records;
  const values = progress.points
    .map((p) => ({
      localDate: p.localDate,
      value:
        metric === 'e1rm'
          ? p.bestE1rmKg
          : metric === 'weight'
            ? p.topWeightKg
            : metric === 'volume'
              ? p.volumeKg
              : p.topReps,
    }))
    .filter((p): p is { localDate: string; value: number } => p.value !== null && p.value > 0);
  const options: readonly { value: Metric; label: string }[] = bodyweight
    ? [
        { value: 'reps', label: 'Reps' },
        { value: 'volume', label: 'Volume' },
      ]
    : [
        { value: 'e1rm', label: 'Est. 1RM' },
        { value: 'weight', label: 'Weight' },
        { value: 'volume', label: 'Volume' },
      ];
  const format = metric === 'reps' ? (v: number) => `${Math.round(v)} reps` : kg;

  return (
    <>
      <View style={styles.records} testID="exercise-records">
        {bodyweight ? (
          <Record
            label="Most reps"
            value={r.reps ? `${r.reps.value}` : '—'}
            date={r.reps?.localDate}
          />
        ) : (
          <>
            <Record
              label="Est. 1RM"
              value={r.e1rmKg ? kg(r.e1rmKg.value) : '—'}
              date={r.e1rmKg?.localDate}
            />
            <Record
              label="Heaviest"
              value={r.weightKg ? `${kg(r.weightKg.value)} × ${r.weightKg.reps}` : '—'}
              date={r.weightKg?.localDate}
            />
          </>
        )}
        <Record
          label="Best volume"
          value={r.volumeKg ? kg(r.volumeKg.value) : '—'}
          date={r.volumeKg?.localDate}
        />
      </View>
      <Card>
        <SegmentedControl
          options={options}
          value={metric}
          onChange={setMetric}
          accessibilityLabel="Chart metric"
          testID="progress-metric"
        />
        <View style={styles.top}>
          <ProgressChart
            points={values}
            label={options.find((o) => o.value === metric)?.label ?? ''}
            format={format}
          />
        </View>
      </Card>
      <SectionHeader title="Recent sessions" />
      {[...progress.points]
        .reverse()
        .slice(0, 8)
        .map((p) => (
          <Card
            key={p.sessionId}
            onPress={() => onOpenWorkout(p.sessionId)}
            testID={`progress-session-${p.sessionId}`}
          >
            <View style={styles.sessionRow}>
              <View style={styles.flex}>
                <Text variant="label.md">{formatDay(p.localDate)}</Text>
                <Text variant="body.sm" color="textSecondary">
                  {p.sets} {p.sets === 1 ? 'set' : 'sets'}
                  {p.topWeightKg ? ` · top ${kg(p.topWeightKg)}` : ` · best ${p.topReps} reps`}
                </Text>
              </View>
              {p.bestE1rmKg ? (
                <Text variant="numeric.md" color="primary">
                  {kg(p.bestE1rmKg)}
                </Text>
              ) : null}
            </View>
          </Card>
        ))}
    </>
  );
}

function Record({ label, value, date }: { label: string; value: string; date?: string }) {
  return (
    <View
      style={styles.record}
      accessible
      accessibilityLabel={`${label}: ${value}${date ? `, ${formatDay(date)}` : ''}`}
    >
      <View style={styles.recordHead}>
        <Icon icon={Trophy} size={16} color="primary" />
        <Text variant="label.sm" color="textMuted" numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text variant="heading.sm" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text variant="body.sm" color="textMuted">
        {date ? formatDay(date) : 'Not yet'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { marginTop: space[3] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  steps: { gap: space[4] },
  step: { flexDirection: 'row', gap: space[3] },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  records: { flexDirection: 'row', gap: space[3] },
  record: {
    flex: 1,
    gap: space[1],
    padding: space[3],
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  recordHead: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  sessionRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
});
