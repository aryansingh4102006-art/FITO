import { getExercise, MUSCLE_LABELS, type PlanSplit, type WorkoutPlan } from '@fito/shared';
import { ArrowDown, ArrowUp, Minus, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { trainingApi, type TrainingApi } from '@/lib/training/api';
import { keys, trainingCache, useQuery } from '@/lib/training/cache';
import { colors, radius, space } from '@/theme';
import { Button, Card, Checkbox, IconButton, PressableScale, Screen, Text, TextField } from '@/ui';
import { formatClock } from '../hooks';
import { ExercisePicker } from '../components/ExercisePicker';
import { ErrorCard, LoadingCard } from '../components/QueryStates';
import { StackHeader } from '../components/StackHeader';
import {
  addDay,
  addExercisesToDay,
  draftFromPlan,
  draftFromTemplate,
  movePlanExercise,
  removeDay,
  removePlanExercise,
  renameDay,
  splitLabel,
  stepTarget,
  toPlanRequest,
  type DraftPlanExercise,
  type PlanDraft,
} from '../plan-draft';

export interface PlanEditorScreenProps {
  /** Null for a new plan, started from `split`. */
  planId: string | null;
  split: PlanSplit;
  onBack: () => void;
  onSaved: (plan: WorkoutPlan) => void;
  onDeleted: () => void;
  api?: Pick<TrainingApi, 'getPlan' | 'createPlan' | 'updatePlan' | 'deletePlan' | 'summary'>;
}

export function PlanEditorScreen(props: PlanEditorScreenProps) {
  const api = props.api ?? trainingApi;
  const existing = useQuery(
    keys.plan(props.planId ?? 'new'),
    () => api.getPlan(props.planId ?? ''),
    {
      enabled: props.planId !== null,
    },
  );
  const title = props.planId ? 'Edit plan' : 'New plan';

  if (props.planId === null)
    return <Editor {...props} api={api} title={title} initial={draftFromTemplate(props.split)} />;
  if (existing.state.status === 'ready')
    return (
      <Editor
        key={existing.state.data.updatedAt}
        {...props}
        api={api}
        title={title}
        initial={draftFromPlan(existing.state.data)}
        isActive={existing.state.data.isActive}
      />
    );
  return (
    <Screen testID="plan-editor">
      <StackHeader eyebrow="Training" title={title} onBack={props.onBack} />
      {existing.state.status === 'error' ? (
        <ErrorCard
          message={existing.state.message}
          offline={existing.state.offline}
          onRetry={() => void existing.reload()}
          testID="plan-error"
        />
      ) : (
        <LoadingCard label="Loading the plan…" />
      )}
    </Screen>
  );
}

function Editor({
  planId,
  onBack,
  onSaved,
  onDeleted,
  api,
  title,
  initial,
  isActive = false,
}: PlanEditorScreenProps & {
  api: NonNullable<PlanEditorScreenProps['api']>;
  title: string;
  initial: PlanDraft;
  isActive?: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [activate, setActivate] = useState(isActive || planId === null);
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    trainingCache.invalidate(keys.plans);
    trainingCache.invalidate('plan:');
    void trainingCache.load(keys.summary, () => api.summary());
  };

  const save = async () => {
    const built = toPlanRequest(draft, activate && !isActive ? true : undefined);
    if (!built.ok) {
      setError(built.message);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const plan = planId
        ? await api.updatePlan(planId, built.request)
        : await api.createPlan(built.request);
      refresh();
      onSaved(plan);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    if (!planId) return;
    Alert.alert('Delete this plan?', 'Workouts you logged with it stay in your history.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await api.deletePlan(planId);
              refresh();
              onDeleted();
            } catch (e) {
              setError(describeError(e));
            }
          })();
        },
      },
    ]);
  };

  return (
    <Screen testID="plan-editor" keyboard>
      <StackHeader eyebrow={splitLabel(draft.split)} title={title} onBack={onBack} />
      <TextField
        label="Plan name"
        value={draft.name}
        onChangeText={(name) => setDraft((d) => ({ ...d, name }))}
        maxLength={60}
        testID="plan-name"
      />

      {draft.days.map((day, dayIndex) => (
        <Card key={day.key} testID={`plan-day-${dayIndex}`}>
          <View style={styles.dayHeader}>
            <View style={styles.flex}>
              <TextField
                label={`Day ${dayIndex + 1}`}
                value={day.name}
                onChangeText={(name) => setDraft((d) => renameDay(d, day.key, name))}
                maxLength={40}
                testID={`plan-day-${dayIndex}-name`}
              />
            </View>
            {draft.days.length > 1 ? (
              <IconButton
                icon={Trash2}
                label={`Remove ${day.name || `day ${dayIndex + 1}`}`}
                onPress={() => setDraft((d) => removeDay(d, day.key))}
                variant="ghost"
                testID={`plan-day-${dayIndex}-remove`}
              />
            ) : null}
          </View>

          {day.exercises.length === 0 ? (
            <Text variant="body.sm" color="textSecondary" style={styles.top}>
              No exercises yet.
            </Text>
          ) : null}
          <View style={styles.exercises}>
            {day.exercises.map((e, i) => (
              <PlanExerciseRow
                key={e.key}
                exercise={e}
                expanded={expanded === e.key}
                isFirst={i === 0}
                isLast={i === day.exercises.length - 1}
                onToggle={() => setExpanded(expanded === e.key ? null : e.key)}
                onStep={(field, by) => setDraft((d) => stepTarget(d, day.key, e.key, field, by))}
                onMove={(by) => setDraft((d) => movePlanExercise(d, day.key, e.key, by))}
                onRemove={() => setDraft((d) => removePlanExercise(d, day.key, e.key))}
                testID={`plan-day-${dayIndex}-exercise-${i}`}
              />
            ))}
          </View>
          <View style={styles.top}>
            <Button
              label="Add exercises"
              variant="secondary"
              leftIcon={Plus}
              onPress={() => setPickingFor(day.key)}
              testID={`plan-day-${dayIndex}-add`}
            />
          </View>
        </Card>
      ))}

      {draft.days.length < 7 ? (
        <Button
          label="Add a day"
          variant="ghost"
          leftIcon={Plus}
          onPress={() => setDraft(addDay)}
          testID="plan-add-day"
        />
      ) : null}

      {!isActive ? (
        <Checkbox
          checked={activate}
          onChange={setActivate}
          label="Make this my active plan"
          testID="plan-activate"
        />
      ) : null}

      {error ? (
        <Text variant="body.sm" color="danger" testID="plan-save-error">
          {error}
        </Text>
      ) : null}
      <Button
        label="Save plan"
        size="lg"
        loading={saving}
        onPress={() => void save()}
        testID="plan-save"
      />
      {planId ? (
        <Button
          label="Delete plan"
          variant="ghost"
          leftIcon={Trash2}
          onPress={confirmDelete}
          testID="plan-delete"
        />
      ) : null}

      <ExercisePicker
        visible={pickingFor !== null}
        title="Add to this day"
        onClose={() => setPickingFor(null)}
        onAdd={(ids) => {
          if (pickingFor) setDraft((d) => addExercisesToDay(d, pickingFor, ids));
          setPickingFor(null);
        }}
      />
    </Screen>
  );
}

function PlanExerciseRow({
  exercise,
  expanded,
  isFirst,
  isLast,
  onToggle,
  onStep,
  onMove,
  onRemove,
  testID,
}: {
  exercise: DraftPlanExercise;
  expanded: boolean;
  isFirst: boolean;
  isLast: boolean;
  onToggle: () => void;
  onStep: (field: 'sets' | 'repMin' | 'repMax' | 'restSec', by: number) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  testID: string;
}) {
  const info = getExercise(exercise.exerciseId);
  const summary = `${exercise.sets} × ${exercise.repMin === exercise.repMax ? exercise.repMin : `${exercise.repMin}–${exercise.repMax}`} · rest ${formatClock(exercise.restSec)}`;
  return (
    <View style={[styles.exercise, expanded && styles.exerciseOpen]} testID={testID}>
      <PressableScale
        onPress={onToggle}
        accessibilityLabel={`${info?.name ?? exercise.exerciseId}, ${summary}`}
        accessibilityHint={expanded ? 'Hides the targets' : 'Shows sets, reps and rest to edit'}
        accessibilityState={{ expanded }}
        style={styles.exerciseRow}
        testID={`${testID}-toggle`}
      >
        <View style={styles.flex}>
          <Text variant="label.md" numberOfLines={1}>
            {info?.name ?? exercise.exerciseId}
          </Text>
          <Text variant="body.sm" color="textSecondary" testID={`${testID}-summary`}>
            {info ? `${MUSCLE_LABELS[info.primary]} · ` : ''}
            {summary}
          </Text>
        </View>
      </PressableScale>
      {expanded ? (
        <View style={styles.editor}>
          <Stepper
            label="Sets"
            value={String(exercise.sets)}
            onStep={(by) => onStep('sets', by)}
            testID={`${testID}-sets`}
          />
          <Stepper
            label="Min reps"
            value={String(exercise.repMin)}
            onStep={(by) => onStep('repMin', by)}
            testID={`${testID}-repmin`}
          />
          <Stepper
            label="Max reps"
            value={String(exercise.repMax)}
            onStep={(by) => onStep('repMax', by)}
            testID={`${testID}-repmax`}
          />
          <Stepper
            label="Rest"
            value={formatClock(exercise.restSec)}
            step={15}
            onStep={(by) => onStep('restSec', by)}
            testID={`${testID}-rest`}
          />
          <View style={styles.rowActions}>
            <IconButton
              icon={ArrowUp}
              label="Move up"
              onPress={() => onMove(-1)}
              disabled={isFirst}
              variant="ghost"
            />
            <IconButton
              icon={ArrowDown}
              label="Move down"
              onPress={() => onMove(1)}
              disabled={isLast}
              variant="ghost"
            />
            <View style={styles.flex} />
            <Button
              label="Remove"
              variant="ghost"
              leftIcon={Trash2}
              onPress={onRemove}
              testID={`${testID}-remove`}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Stepper({
  label,
  value,
  onStep,
  step = 1,
  testID,
}: {
  label: string;
  value: string;
  onStep: (by: number) => void;
  step?: number;
  testID: string;
}) {
  return (
    <View style={styles.stepper}>
      <Text variant="body.md" color="textSecondary" style={styles.flex}>
        {label}
      </Text>
      <IconButton
        icon={Minus}
        label={`Less ${label.toLowerCase()}`}
        onPress={() => onStep(-step)}
        testID={`${testID}-minus`}
      />
      <Text variant="numeric.md" style={styles.value} testID={`${testID}-value`}>
        {value}
      </Text>
      <IconButton
        icon={Plus}
        label={`More ${label.toLowerCase()}`}
        onPress={() => onStep(step)}
        testID={`${testID}-plus`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { marginTop: space[3] },
  dayHeader: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  exercises: { gap: space[2], marginTop: space[3] },
  exercise: {
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  exerciseOpen: { borderColor: colors.primaryBorder },
  exerciseRow: { padding: space[3], minHeight: 56, justifyContent: 'center' },
  editor: { paddingHorizontal: space[3], paddingBottom: space[3], gap: space[2] },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  value: { minWidth: 48, textAlign: 'center' },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
});
