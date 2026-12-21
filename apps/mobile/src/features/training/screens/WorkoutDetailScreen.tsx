import { PR_LABELS, type WorkoutSession } from '@fito/shared';
import { Clock, Layers, PartyPopper, Repeat, Trash2, Trophy, Weight } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { formatInteger } from '@/lib/format';
import { trainingApi, type TrainingApi } from '@/lib/training/api';
import { keys, trainingCache, useQuery } from '@/lib/training/cache';
import { formatNumber, fromKg, type WeightUnit } from '@/lib/training/workout';
import { colors, radius, space } from '@/theme';
import { Button, Card, Icon, PressableScale, Screen, SectionHeader, StatTile, Text } from '@/ui';
import { ErrorCard, LoadingCard } from '../components/QueryStates';
import { StackHeader } from '../components/StackHeader';
import { formatDay, formatDuration, useWeightUnit } from '../hooks';
import { formatPr } from './TrainScreen';

export interface WorkoutDetailScreenProps {
  workoutId: string;
  /** Just finished: show the celebration header. */
  celebrate?: boolean;
  onBack: () => void;
  onOpenExercise: (exerciseId: string) => void;
  onDeleted: () => void;
  api?: Pick<TrainingApi, 'getWorkout' | 'deleteWorkout' | 'summary'>;
}

export function WorkoutDetailScreen({
  workoutId,
  celebrate = false,
  onBack,
  onOpenExercise,
  onDeleted,
  api = trainingApi,
}: WorkoutDetailScreenProps) {
  const unit = useWeightUnit();
  const workout = useQuery(keys.workout(workoutId), () => api.getWorkout(workoutId));
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmDelete = () =>
    Alert.alert(
      'Delete this workout?',
      'It is removed from your history, and your records are recalculated without it.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeleting(true);
              setError(null);
              try {
                await api.deleteWorkout(workoutId);
                trainingCache.invalidate(keys.history);
                trainingCache.invalidate('progress:');
                trainingCache.invalidate(keys.workout(workoutId));
                void trainingCache.load(keys.summary, () => api.summary());
                onDeleted();
              } catch (e) {
                setError(describeError(e));
                setDeleting(false);
              }
            })();
          },
        },
      ],
    );

  return (
    <Screen testID="workout-detail">
      <StackHeader
        eyebrow={
          workout.state.status === 'ready' ? formatDay(workout.state.data.localDate) : 'Workout'
        }
        title={workout.state.status === 'ready' ? workout.state.data.name : 'Workout'}
        onBack={onBack}
      />
      {workout.state.status === 'ready' ? (
        <Detail
          session={workout.state.data}
          unit={unit}
          celebrate={celebrate}
          onOpenExercise={onOpenExercise}
        />
      ) : workout.state.status === 'error' ? (
        <ErrorCard
          message={workout.state.message}
          offline={workout.state.offline}
          onRetry={() => void workout.reload()}
          testID="workout-error"
        />
      ) : (
        <LoadingCard label="Loading the workout…" />
      )}
      {error ? (
        <Text variant="body.sm" color="danger">
          {error}
        </Text>
      ) : null}
      {workout.state.status === 'ready' ? (
        <Button
          label="Delete workout"
          variant="ghost"
          leftIcon={Trash2}
          loading={deleting}
          onPress={confirmDelete}
          testID="workout-delete"
        />
      ) : null}
    </Screen>
  );
}

const SET_TYPE_LABEL = {
  working: '',
  warmup: 'Warm-up',
  drop: 'Drop',
  failure: 'Failure',
} as const;

function Detail({
  session,
  unit,
  celebrate,
  onOpenExercise,
}: {
  session: WorkoutSession;
  unit: WeightUnit;
  celebrate: boolean;
  onOpenExercise: (exerciseId: string) => void;
}) {
  const kg = (v: number) =>
    v >= 1000 ? formatInteger(Math.round(fromKg(v, unit))) : formatNumber(fromKg(v, unit));
  return (
    <>
      {celebrate ? (
        <Card variant="hero" testID="workout-celebrate">
          <View style={styles.row}>
            <Icon icon={PartyPopper} size={28} color="primary" />
            <View style={styles.flex}>
              <Text variant="heading.md">Workout saved</Text>
              <Text variant="body.md" color="textSecondary">
                {session.prs.length === 0
                  ? 'Nice work. Every set is in your history.'
                  : session.prs.length === 1
                    ? 'You set a new personal record.'
                    : `You set ${session.prs.length} new personal records.`}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}
      <View style={styles.tiles}>
        <StatTile
          label="Duration"
          icon={Clock}
          value={formatDuration(session.durationSec)}
          testID="detail-duration"
        />
        <StatTile
          label="Volume"
          icon={Weight}
          value={kg(session.totalVolumeKg)}
          unit={unit}
          testID="detail-volume"
        />
      </View>
      <View style={styles.tiles}>
        <StatTile
          label="Sets"
          icon={Layers}
          value={String(session.totalSets)}
          testID="detail-sets"
        />
        <StatTile
          label="Reps"
          icon={Repeat}
          value={formatInteger(session.totalReps)}
          testID="detail-reps"
        />
      </View>

      {session.prs.length > 0 ? (
        <>
          <SectionHeader title="Personal records" />
          <Card variant="accent" testID="detail-prs">
            <View style={styles.list}>
              {session.prs.map((pr) => (
                <View key={`${pr.exerciseId}-${pr.type}`} style={styles.row}>
                  <Icon icon={Trophy} size={20} color="primary" />
                  <View style={styles.flex}>
                    <Text variant="label.md">{pr.exerciseName}</Text>
                    <Text variant="body.sm" color="textSecondary">
                      {PR_LABELS[pr.type]}
                      {pr.previous !== null
                        ? ` · was ${formatPr({ type: pr.type, value: pr.previous }, unit)}`
                        : ''}
                    </Text>
                  </View>
                  <Text variant="numeric.md" color="primary">
                    {formatPr(pr, unit)}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        </>
      ) : null}

      <SectionHeader title="Exercises" />
      {session.exercises.map((e, i) => {
        let number = 0;
        return (
          <Card key={`${e.exerciseId}-${i}`} testID={`detail-exercise-${i}`}>
            <PressableScale
              onPress={() => onOpenExercise(e.exerciseId)}
              accessibilityLabel={`${e.name} progress`}
            >
              <Text variant="heading.sm">{e.name}</Text>
              <Text variant="body.sm" color="textSecondary">
                {kg(e.volumeKg)} {unit} volume
                {e.bestE1rmKg ? ` · est. 1RM ${kg(e.bestE1rmKg)} ${unit}` : ''}
              </Text>
            </PressableScale>
            <View style={styles.sets}>
              {e.sets.map((s, j) => {
                if (s.type !== 'warmup') number += 1;
                return (
                  <View key={j} style={styles.setRow}>
                    <View style={[styles.setNo, s.type !== 'working' && styles.setNoSpecial]}>
                      <Text
                        variant="label.md"
                        color={s.type === 'working' ? 'textSecondary' : 'warning'}
                      >
                        {s.type === 'working' ? number : SET_TYPE_LABEL[s.type].charAt(0)}
                      </Text>
                    </View>
                    <Text variant="numeric.md" style={styles.flex}>
                      {s.weightKg > 0 ? `${kg(s.weightKg)} ${unit} × ${s.reps}` : `${s.reps} reps`}
                    </Text>
                    {s.type !== 'working' ? (
                      <Text variant="body.sm" color="textMuted">
                        {SET_TYPE_LABEL[s.type]}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </Card>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  tiles: { flexDirection: 'row', gap: space[3] },
  list: { gap: space[3] },
  sets: { gap: space[2], marginTop: space[3] },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  setNo: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setNoSpecial: { borderWidth: 1, borderColor: colors.warning },
});
