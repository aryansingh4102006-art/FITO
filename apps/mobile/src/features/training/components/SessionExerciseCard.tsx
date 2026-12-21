import { getExercise, MUSCLE_LABELS } from '@fito/shared';
import { ArrowDown, ArrowUp, Info, Minus, Plus, Timer, Trash2 } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import {
  formatNumber,
  fromKg,
  placeholderFor,
  type DraftExercise,
  type DraftSet,
  type WeightUnit,
} from '@/lib/training/workout';
import { colors, radius, space } from '@/theme';
import { Card, Icon, IconButton, PressableScale, Text } from '@/ui';
import { formatClock } from '../hooks';
import { SET_COLUMNS, SetRow } from './SetRow';

export interface SessionExerciseCardProps {
  exercise: DraftExercise;
  unit: WeightUnit;
  isFirst: boolean;
  isLast: boolean;
  onSetChange: (setKey: string, patch: Partial<Pick<DraftSet, 'weight' | 'reps'>>) => void;
  onToggleDone: (setKey: string) => void;
  onCycleType: (setKey: string) => void;
  onRemoveSet: (setKey: string) => void;
  onAddSet: () => void;
  onRest: (restSec: number) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onInfo: () => void;
}

export function SessionExerciseCard({
  exercise,
  unit,
  isFirst,
  isLast,
  onSetChange,
  onToggleDone,
  onCycleType,
  onRemoveSet,
  onAddSet,
  onRest,
  onMove,
  onRemove,
  onInfo,
}: SessionExerciseCardProps) {
  const info = getExercise(exercise.exerciseId);
  const bodyweight = info?.tracking === 'reps';
  const done = exercise.sets.filter((s) => s.done).length;
  const previousWorking = exercise.previous?.filter((s) => s.type !== 'warmup') ?? [];
  const testID = `session-exercise-${exercise.exerciseId}`;
  // 1-based numbers for non-warm-up sets.
  const numbers = exercise.sets.map(
    (_, i) => exercise.sets.slice(0, i + 1).filter((x) => x.type !== 'warmup').length,
  );

  return (
    <Card testID={testID}>
      <View style={styles.header}>
        <PressableScale
          onPress={onInfo}
          style={styles.title}
          accessibilityLabel={`${info?.name ?? 'Exercise'} details`}
        >
          <Text variant="heading.sm" numberOfLines={2}>
            {info?.name ?? exercise.exerciseId}
          </Text>
          <Text variant="body.sm" color="textSecondary">
            {info ? MUSCLE_LABELS[info.primary] : ''}
            {exercise.target ? ` · ${exercise.target.repMin}–${exercise.target.repMax} reps` : ''}
            {` · ${done}/${exercise.sets.length} sets`}
          </Text>
        </PressableScale>
        <IconButton icon={Info} label="Exercise instructions" onPress={onInfo} variant="ghost" />
      </View>

      <View style={styles.restRow}>
        <Icon icon={Timer} size={16} color="textMuted" />
        <Text variant="body.sm" color="textSecondary" style={styles.flex}>
          Rest {exercise.restSec > 0 ? formatClock(exercise.restSec) : 'off'}
        </Text>
        <IconButton
          icon={Minus}
          label="Shorter rest"
          onPress={() => onRest(exercise.restSec - 15)}
          variant="ghost"
          testID={`${testID}-rest-minus`}
        />
        <IconButton
          icon={Plus}
          label="Longer rest"
          onPress={() => onRest(exercise.restSec + 15)}
          variant="ghost"
          testID={`${testID}-rest-plus`}
        />
      </View>

      <View style={styles.columns} importantForAccessibility="no-hide-descendants">
        <Text
          variant="label.sm"
          color="textMuted"
          style={{ width: SET_COLUMNS.type, textAlign: 'center' }}
        >
          Set
        </Text>
        <Text variant="label.sm" color="textMuted" style={styles.flex}>
          Previous
        </Text>
        <Text variant="label.sm" color="textMuted" style={styles.inputCol}>
          {bodyweight ? `+${unit}` : unit}
        </Text>
        <Text variant="label.sm" color="textMuted" style={styles.inputCol}>
          Reps
        </Text>
        <View style={{ width: SET_COLUMNS.done }} />
      </View>

      <View style={styles.sets}>
        {exercise.sets.map((s, index) => {
          const prev = previousWorking[index];
          return (
            <SetRow
              key={s.key}
              set={s}
              number={numbers[index] ?? index + 1}
              previous={prev ? `${formatNumber(fromKg(prev.weightKg, unit))} × ${prev.reps}` : '—'}
              placeholder={placeholderFor(exercise, index, unit)}
              unit={unit}
              bodyweight={bodyweight}
              onChange={(patch) => onSetChange(s.key, patch)}
              onToggleDone={() => onToggleDone(s.key)}
              onCycleType={() => onCycleType(s.key)}
              onRemove={() => onRemoveSet(s.key)}
              testID={`${testID}-set-${index}`}
            />
          );
        })}
      </View>

      <View style={styles.actions}>
        <PressableScale
          onPress={onAddSet}
          style={styles.addSet}
          accessibilityLabel="Add set"
          testID={`${testID}-add-set`}
        >
          <Icon icon={Plus} size={16} color="primary" />
          <Text variant="label.md" color="primary">
            Add set
          </Text>
        </PressableScale>
        <IconButton
          icon={ArrowUp}
          label="Move exercise up"
          onPress={() => onMove(-1)}
          disabled={isFirst}
          variant="ghost"
        />
        <IconButton
          icon={ArrowDown}
          label="Move exercise down"
          onPress={() => onMove(1)}
          disabled={isLast}
          variant="ghost"
        />
        <IconButton
          icon={Trash2}
          label="Remove exercise"
          onPress={onRemove}
          variant="ghost"
          testID={`${testID}-remove`}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  title: { flex: 1, gap: 2 },
  flex: { flex: 1 },
  restRow: { flexDirection: 'row', alignItems: 'center', gap: space[1], marginTop: space[1] },
  columns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[1],
    marginTop: space[2],
  },
  inputCol: { width: SET_COLUMNS.input, textAlign: 'center' },
  sets: { gap: space[1], marginTop: space[1] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space[1], marginTop: space[3] },
  addSet: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
  },
});
