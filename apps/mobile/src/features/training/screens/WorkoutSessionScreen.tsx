import { getExercise, MUSCLE_LABELS } from '@fito/shared';
import { AlertCircle, ChevronDown, Dumbbell, Plus, Trash2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  activeWorkoutStore,
  useStoreState,
  type ActiveWorkoutStore,
  type ActiveWorkoutState,
} from '@/lib/training/active-workout';
import {
  addExercises,
  addSet,
  adjustRest,
  cycleSetType,
  formatNumber,
  fromKg,
  incompleteSets,
  liveTotals,
  moveExercise,
  removeExercise,
  removeSet,
  rename,
  setRestTime,
  skipRest,
  toggleSetDone,
  updateSet,
} from '@/lib/training/workout';
import { colors, fontFamily, layout, maxFontSizeMultiplier, radius, space } from '@/theme';
import { Button, Card, EmptyState, Icon, IconButton, Text, useKeyboardReveal } from '@/ui';
import { ExercisePicker } from '../components/ExercisePicker';
import { LoadingCard } from '../components/QueryStates';
import { RestTimerBar } from '../components/RestTimerBar';
import { SessionExerciseCard } from '../components/SessionExerciseCard';
import { formatClock, useNow } from '../hooks';

export interface WorkoutSessionScreenProps {
  /** Leaves the screen; the workout keeps running and can be resumed from Train. */
  onClose: () => void;
  /** The workout reached the server. */
  onFinished: (sessionId: string) => void;
  /** Injectable for tests. */
  store?: ActiveWorkoutStore;
}

export function WorkoutSessionScreen({
  store = activeWorkoutStore,
  ...props
}: WorkoutSessionScreenProps) {
  const state = useStoreState(store);
  return <SessionView {...props} state={state} store={store} />;
}

function SessionView({
  onClose,
  onFinished,
  store,
  state,
}: Omit<WorkoutSessionScreenProps, 'store'> & {
  store: ActiveWorkoutStore;
  state: ActiveWorkoutState;
}) {
  const insets = useSafeAreaInsets();
  const w = state.active;
  const now = useNow(!!w);
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const kb = useKeyboardReveal(scrollRef, !!w);

  // Capped at the rest length: the clock tick can be up to a second older than the tap.
  const restLeft = w?.rest ? Math.min(w.rest.totalSec, Math.ceil((w.rest.endsAt - now) / 1000)) : 0;
  // The countdown ended: clear it from the saved workout.
  useEffect(() => {
    if (w?.rest && restLeft <= 0) store.update(skipRest);
  }, [w?.rest, restLeft, store]);

  if (state.status === 'loading')
    return (
      <View style={[styles.root, { paddingTop: insets.top + space[4] }]}>
        <View style={styles.pad}>
          <LoadingCard label="Opening your workout…" />
        </View>
      </View>
    );

  if (!w)
    return (
      <View
        style={[styles.root, styles.pad, { paddingTop: insets.top + space[4] }]}
        testID="session-empty"
      >
        <EmptyState
          icon={Dumbbell}
          title="No workout in progress"
          message="Start one from Home or Train: from your plan, or an empty workout."
          action={<Button label="Back to Train" onPress={onClose} />}
        />
      </View>
    );

  const totals = liveTotals(w);
  const elapsed = Math.floor((now - new Date(w.startedAt).getTime()) / 1000);
  const unit = w.unit;

  const finish = async () => {
    setSaving(true);
    setMessage(null);
    const result = await store.finish();
    setSaving(false);
    if (result.status === 'saved') onFinished(result.session.id);
    else if (result.status === 'queued') {
      Alert.alert('Workout saved', result.message);
      onClose();
    } else setMessage(result.message);
  };

  const confirmFinish = () => {
    const open = incompleteSets(w);
    if (totals.sets === 0 && w.exercises.every((e) => e.sets.every((s) => !s.done))) {
      setMessage('Tick off at least one set before finishing.');
      return;
    }
    if (open === 0) void finish();
    else
      Alert.alert(
        'Finish workout?',
        `${open === 1 ? '1 set isn’t' : `${open} sets aren’t`} ticked off and won’t be saved.`,
        [
          { text: 'Keep going', style: 'cancel' },
          { text: 'Finish', onPress: () => void finish() },
        ],
      );
  };

  const confirmDiscard = () =>
    Alert.alert('Discard workout?', 'Every set in this workout will be deleted from this phone.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          store.discard();
          onClose();
        },
      },
    ]);

  const info = infoId ? getExercise(infoId) : undefined;

  return (
    <View style={styles.root} testID="workout-session">
      <View style={[styles.top, { paddingTop: insets.top + space[2] }]}>
        <IconButton
          icon={ChevronDown}
          label="Minimise workout"
          onPress={onClose}
          testID="session-minimise"
        />
        <View style={styles.flex}>
          <TextInput
            value={w.name}
            onChangeText={(name) => store.update((x) => rename(x, name.slice(0, 60)))}
            accessibilityLabel="Workout name"
            maxFontSizeMultiplier={maxFontSizeMultiplier}
            style={styles.name}
            testID="session-name"
          />
          <Text variant="body.sm" color="textSecondary" testID="session-stats">
            {formatClock(elapsed)} · {totals.sets} {totals.sets === 1 ? 'set' : 'sets'} ·{' '}
            {formatNumber(fromKg(totals.volumeKg, unit))} {unit}
          </Text>
        </View>
        <Button label="Finish" onPress={confirmFinish} loading={saving} testID="session-finish" />
      </View>

      {/* On Android, pad above the keyboard and keep the focused set field in view. Dragging the
          list no longer closes the keyboard, so the lower sets can be reached while typing. */}
      <KeyboardAvoidingView style={styles.flex} behavior={kb.behavior}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + (w.rest ? 140 : space[10]) },
          ]}
          keyboardShouldPersistTaps="handled"
          {...kb.scrollProps}
        >
          {message ? (
            <Card testID="session-message">
              <View style={styles.message}>
                <Icon icon={AlertCircle} size={20} color="warning" />
                <Text variant="body.md" style={styles.flex}>
                  {message}
                </Text>
                <IconButton
                  icon={X}
                  label="Dismiss"
                  onPress={() => setMessage(null)}
                  variant="ghost"
                />
              </View>
            </Card>
          ) : null}

          {w.exercises.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="Add your first exercise"
              message="Pick from the library. Sets you tick off are saved on this phone as you go."
              testID="session-no-exercises"
            />
          ) : null}

          {w.exercises.map((e, i) => (
            <SessionExerciseCard
              key={e.key}
              exercise={e}
              unit={unit}
              isFirst={i === 0}
              isLast={i === w.exercises.length - 1}
              onSetChange={(setKey, patch) =>
                store.update((x) => updateSet(x, e.key, setKey, patch))
              }
              onToggleDone={(setKey) => {
                let error: string | null = null;
                store.update((x) => {
                  const r = toggleSetDone(x, e.key, setKey, Date.now());
                  error = r.error;
                  return r.workout;
                });
                setMessage(error);
              }}
              onCycleType={(setKey) => store.update((x) => cycleSetType(x, e.key, setKey))}
              onRemoveSet={(setKey) =>
                Alert.alert('Remove this set?', undefined, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: () => store.update((x) => removeSet(x, e.key, setKey)),
                  },
                ])
              }
              onAddSet={() => store.update((x) => addSet(x, e.key))}
              onRest={(sec) => store.update((x) => setRestTime(x, e.key, sec))}
              onMove={(by) => store.update((x) => moveExercise(x, e.key, by))}
              onRemove={() =>
                Alert.alert(
                  'Remove exercise?',
                  `${getExercise(e.exerciseId)?.name ?? 'This exercise'} and its sets will be removed from this workout.`,
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Remove',
                      style: 'destructive',
                      onPress: () => store.update((x) => removeExercise(x, e.key)),
                    },
                  ],
                )
              }
              onInfo={() => setInfoId(e.exerciseId)}
            />
          ))}

          <Button
            label="Add exercises"
            leftIcon={Plus}
            variant="secondary"
            onPress={() => setPicking(true)}
            testID="session-add-exercises"
          />
          <Button
            label="Discard workout"
            leftIcon={Trash2}
            variant="ghost"
            onPress={confirmDiscard}
            testID="session-discard"
          />
        </ScrollView>
      </KeyboardAvoidingView>

      {w.rest && restLeft > 0 ? (
        <View style={[styles.restDock, { bottom: insets.bottom + space[3] }]}>
          <RestTimerBar
            remainingSec={restLeft}
            totalSec={w.rest.totalSec}
            onAdjust={(by) => store.update((x) => adjustRest(x, by, Date.now()))}
            onSkip={() => store.update(skipRest)}
          />
        </View>
      ) : null}

      <ExercisePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onAdd={(ids) => {
          setPicking(false);
          store.update((x) => addExercises(x, ids));
          void store.loadPrevious();
        }}
      />

      <Modal
        visible={!!info}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoId(null)}
      >
        <View style={styles.scrim}>
          <View
            style={[styles.sheet, { paddingBottom: insets.bottom + space[5] }]}
            testID="exercise-info"
          >
            <View style={styles.sheetHeader}>
              <Text variant="heading.md" style={styles.flex}>
                {info?.name}
              </Text>
              <IconButton icon={X} label="Close" onPress={() => setInfoId(null)} />
            </View>
            {info ? (
              <Text variant="body.sm" color="textSecondary">
                {MUSCLE_LABELS[info.primary]}
                {info.secondary.length
                  ? ` · also ${info.secondary.map((m) => MUSCLE_LABELS[m]).join(', ')}`
                  : ''}
              </Text>
            ) : null}
            {info?.instructions.map((step, i) => (
              <View key={step} style={styles.step}>
                <Text variant="label.md" color="primary">
                  {i + 1}
                </Text>
                <Text variant="body.md" style={styles.flex}>
                  {step}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  pad: { paddingHorizontal: layout.screenPaddingX },
  flex: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  name: {
    color: colors.textPrimary,
    fontFamily: fontFamily.displayBold,
    fontSize: 22,
    paddingVertical: 0,
  },
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space[4], gap: layout.cardGap },
  message: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  restDock: { position: 'absolute', left: layout.screenPaddingX, right: layout.screenPaddingX },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.bgElevated,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space[5],
    gap: space[3],
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  step: { flexDirection: 'row', gap: space[3] },
});
