import { PR_LABELS, type PersonalRecord, type TrainingSummary } from '@fito/shared';
import { useFocusEffect } from 'expo-router';
import {
  BookOpen,
  CalendarRange,
  CloudUpload,
  Dumbbell,
  Flame,
  History,
  Layers,
  ListChecks,
  Play,
  Plus,
  Timer,
  Trophy,
  Weight,
} from 'lucide-react-native';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/lib/auth/useSession';
import { weekdayInitial } from '@/lib/dates';
import { formatInteger } from '@/lib/format';
import { activeWorkoutStore, useActiveWorkout } from '@/lib/training/active-workout';
import { trainingApi } from '@/lib/training/api';
import { keys, useQuery } from '@/lib/training/cache';
import { formatNumber, fromKg, liveTotals, type WeightUnit } from '@/lib/training/workout';
import { colors, radius, space } from '@/theme';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  PressableScale,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatTile,
  Text,
} from '@/ui';
import { WeekStrip } from '@/features/dashboard';
import { ErrorCard, LoadingCard } from '../components/QueryStates';
import { WorkoutCard } from '../components/WorkoutCard';
import { formatClock, formatDay, useNow, useWeightUnit } from '../hooks';
import { planDayInput, startWorkoutFlow } from '../start';

export interface TrainNavigation {
  onOpenSession: () => void;
  onOpenPlans: () => void;
  onOpenExercises: () => void;
  onOpenExercise: (exerciseId: string) => void;
  onOpenHistory: () => void;
  onOpenWorkout: (sessionId: string) => void;
}

/** The Train screen (opened from Home and Progress): today's workout, this week, records and recent sessions. */
export function TrainScreen(nav: TrainNavigation) {
  const session = useSession();
  if (session.status !== 'signedIn') return <TrainIntro onOpenExercises={nav.onOpenExercises} />;
  return <TrainDashboard {...nav} />;
}

function TrainIntro({ onOpenExercises }: { onOpenExercises: () => void }) {
  return (
    <Screen testID="train-screen">
      <ScreenHeader eyebrow="Training" title="Train" />
      <EmptyState
        icon={Dumbbell}
        title="Sign in to track workouts"
        message="Plans, live workouts with rest timers, personal records and strength progress are saved to your FITO account."
        testID="train-signed-out"
        action={
          <Button
            label="Browse exercises"
            variant="secondary"
            leftIcon={BookOpen}
            onPress={onOpenExercises}
          />
        }
      />
    </Screen>
  );
}

export function formatPr(pr: Pick<PersonalRecord, 'type' | 'value'>, unit: WeightUnit): string {
  if (pr.type === 'reps') return `${pr.value} reps`;
  const v = fromKg(pr.value, unit);
  return `${v >= 1000 ? formatInteger(Math.round(v)) : formatNumber(v)} ${unit}`;
}

function TrainDashboard({
  onOpenSession,
  onOpenPlans,
  onOpenExercises,
  onOpenExercise,
  onOpenHistory,
  onOpenWorkout,
}: TrainNavigation) {
  const unit = useWeightUnit();
  const workout = useActiveWorkout();
  const summary = useQuery(keys.summary, () => trainingApi.summary());
  const ready = summary.state.status === 'ready' ? summary.state.data : null;
  const activePlanId = ready?.activePlan?.id ?? null;
  const plan = useQuery(
    keys.plan(activePlanId ?? 'none'),
    () => trainingApi.getPlan(activePlanId ?? ''),
    {
      enabled: !!activePlanId,
    },
  );

  const { reload } = summary;
  useFocusEffect(
    useCallback(() => {
      void reload();
      void activeWorkoutStore.syncPending();
    }, [reload]),
  );

  const startEmpty = () => startWorkoutFlow({ name: 'Workout' }, unit, onOpenSession);
  const startNext = () => {
    if (plan.state.status !== 'ready' || !ready?.activePlan) return;
    startWorkoutFlow(
      planDayInput(plan.state.data, ready.activePlan.nextDay.index),
      unit,
      onOpenSession,
    );
  };

  return (
    <Screen testID="train-screen">
      <ScreenHeader
        eyebrow="Training"
        title="Train"
        trailing={
          ready && ready.streakWeeks > 0 ? (
            <Badge
              tone="primary"
              icon={Flame}
              label={ready.streakWeeks === 1 ? '1 week streak' : `${ready.streakWeeks} week streak`}
              testID="train-streak"
            />
          ) : null
        }
      />

      {workout.active ? <ResumeCard onPress={onOpenSession} /> : null}

      {workout.pending.length > 0 ? (
        <Card testID="pending-uploads">
          <View style={styles.row}>
            <Icon icon={CloudUpload} size={20} color="warning" />
            <View style={styles.flex}>
              <Text variant="label.md">
                {workout.pending.length === 1
                  ? '1 workout waiting to upload'
                  : `${workout.pending.length} workouts waiting to upload`}
              </Text>
              <Text variant="body.sm" color="textSecondary">
                Saved on this phone. It uploads when you’re online.
              </Text>
            </View>
          </View>
          {workout.pending
            .filter((p) => p.error)
            .map((p) => (
              <View key={p.request.clientId} style={styles.pendingError}>
                <Text variant="body.sm" color="danger" style={styles.flex}>
                  {p.request.name}: {p.error}
                </Text>
                <Button
                  label="Discard"
                  variant="ghost"
                  onPress={() => activeWorkoutStore.discardPending(p.request.clientId)}
                />
              </View>
            ))}
          <View style={styles.top}>
            <Button
              label="Upload now"
              variant="secondary"
              leftIcon={CloudUpload}
              loading={workout.syncing}
              onPress={() => void activeWorkoutStore.syncPending()}
              testID="pending-sync"
            />
          </View>
        </Card>
      ) : null}

      {summary.state.status === 'loading' || summary.state.status === 'idle' ? (
        <LoadingCard label="Loading your training…" testID="train-loading" />
      ) : null}
      {summary.state.status === 'error' ? (
        <ErrorCard
          message={summary.state.message}
          offline={summary.state.offline}
          onRetry={() => void summary.reload()}
          testID="train-error"
        />
      ) : null}

      {ready ? (
        <NextWorkoutCard
          summary={ready}
          planReady={plan.state.status === 'ready'}
          onStart={startNext}
          onOpenPlans={onOpenPlans}
        />
      ) : null}

      <View style={styles.actions}>
        <Action
          icon={Plus}
          label="Empty workout"
          onPress={startEmpty}
          testID="train-start-empty"
          primary
        />
        <Action icon={ListChecks} label="Plans" onPress={onOpenPlans} testID="train-plans" />
        <Action
          icon={BookOpen}
          label="Exercises"
          onPress={onOpenExercises}
          testID="train-exercises"
        />
        <Action icon={History} label="History" onPress={onOpenHistory} testID="train-history" />
      </View>

      {ready ? (
        <>
          <SectionHeader title="This week" />
          <WeekStrip
            week={ready.week}
            todayLocalDate={ready.localDate}
            weekdayInitials={ready.week.map((d) => {
              const [y, m, day] = d.localDate.split('-').map(Number) as [number, number, number];
              return weekdayInitial(new Date(y, m - 1, day));
            })}
          />
          <View style={styles.tiles}>
            <StatTile
              label="Workouts"
              icon={CalendarRange}
              value={String(ready.thisWeek.sessions)}
              testID="stat-sessions"
            />
            <StatTile
              label="Volume"
              icon={Weight}
              value={formatInteger(Math.round(fromKg(ready.thisWeek.volumeKg, unit)))}
              unit={unit}
              testID="stat-volume"
            />
          </View>
          <View style={styles.tiles}>
            <StatTile
              label="Sets"
              icon={Layers}
              value={String(ready.thisWeek.sets)}
              testID="stat-sets"
            />
            <StatTile
              label="All workouts"
              icon={Dumbbell}
              value={formatInteger(ready.totals.sessions)}
              testID="stat-total"
            />
          </View>

          {ready.recentPrs.length > 0 ? (
            <>
              <SectionHeader title="Recent PRs" />
              <Card testID="recent-prs">
                <View style={styles.list}>
                  {ready.recentPrs.map((pr) => (
                    <PressableScale
                      key={`${pr.sessionId}-${pr.exerciseId}`}
                      onPress={() => onOpenExercise(pr.exerciseId)}
                      style={styles.prRow}
                      accessibilityLabel={`${pr.exerciseName}, ${PR_LABELS[pr.type]} ${formatPr(pr, unit)}`}
                    >
                      <View style={styles.trophy}>
                        <Icon icon={Trophy} size={16} color="primary" />
                      </View>
                      <View style={styles.flex}>
                        <Text variant="label.md" numberOfLines={1}>
                          {pr.exerciseName}
                        </Text>
                        <Text variant="body.sm" color="textSecondary">
                          {PR_LABELS[pr.type]} · {formatDay(pr.localDate)}
                        </Text>
                      </View>
                      <Text variant="numeric.md" color="primary">
                        {formatPr(pr, unit)}
                      </Text>
                    </PressableScale>
                  ))}
                </View>
              </Card>
            </>
          ) : null}

          <SectionHeader
            title="Recent workouts"
            actionLabel={ready.recentSessions.length ? 'See all' : undefined}
            onAction={ready.recentSessions.length ? onOpenHistory : undefined}
          />
          {ready.recentSessions.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="No workouts yet"
              message="Start your plan’s next day or an empty workout. Volume, PRs and progress fill in as you log."
              testID="train-empty"
            />
          ) : (
            ready.recentSessions.map((s) => (
              <WorkoutCard key={s.id} workout={s} unit={unit} onPress={() => onOpenWorkout(s.id)} />
            ))
          )}
        </>
      ) : null}
    </Screen>
  );
}

function ResumeCard({ onPress }: { onPress: () => void }) {
  const { active } = useActiveWorkout();
  const now = useNow(!!active);
  if (!active) return null;
  const totals = liveTotals(active);
  const elapsed = Math.floor((now - new Date(active.startedAt).getTime()) / 1000);
  return (
    <Card
      variant="accent"
      onPress={onPress}
      testID="resume-workout"
      accessibilityLabel={`Resume ${active.name}`}
    >
      <View style={styles.row}>
        <View style={styles.live}>
          <Icon icon={Timer} size={20} color="onPrimary" />
        </View>
        <View style={styles.flex}>
          <Text variant="label.sm" color="primary">
            Workout in progress
          </Text>
          <Text variant="heading.sm" numberOfLines={1}>
            {active.name}
          </Text>
          <Text variant="body.sm" color="textSecondary">
            {formatClock(elapsed)} · {totals.sets} {totals.sets === 1 ? 'set' : 'sets'} done
          </Text>
        </View>
        <Icon icon={Play} size={24} color="primary" />
      </View>
    </Card>
  );
}

function NextWorkoutCard({
  summary,
  planReady,
  onStart,
  onOpenPlans,
}: {
  summary: TrainingSummary;
  planReady: boolean;
  onStart: () => void;
  onOpenPlans: () => void;
}) {
  const plan = summary.activePlan;
  if (!plan)
    return (
      <Card testID="no-plan">
        <View style={styles.row}>
          <View style={styles.trophy}>
            <Icon icon={ListChecks} size={20} color="primary" />
          </View>
          <View style={styles.flex}>
            <Text variant="heading.sm">Pick a training plan</Text>
            <Text variant="body.sm" color="textSecondary">
              Push Pull Legs, Upper / Lower, Bro Split, Full Body or your own. FITO suggests the
              next day each time.
            </Text>
          </View>
        </View>
        <View style={styles.top}>
          <Button label="Choose a plan" onPress={onOpenPlans} testID="choose-plan" />
        </View>
      </Card>
    );
  const day = plan.nextDay;
  return (
    <Card variant="hero" testID="next-workout">
      <Text variant="label.sm" color="primary">
        Today’s workout · {plan.name}
      </Text>
      <Text variant="display.lg" numberOfLines={1}>
        {day.name}
      </Text>
      <Text variant="body.md" color="textSecondary">
        {day.exerciseCount} exercises · about {day.estimatedMinutes} min
        {day.muscles.length ? ` · ${day.muscles.join(', ')}` : ''}
      </Text>
      <View style={styles.top}>
        <Button
          label="Start workout"
          leftIcon={Play}
          size="lg"
          onPress={onStart}
          disabled={!planReady}
          testID="start-next"
        />
      </View>
    </Card>
  );
}

function Action({
  icon,
  label,
  onPress,
  testID,
  primary,
}: {
  icon: typeof Plus;
  label: string;
  onPress: () => void;
  testID: string;
  primary?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.action, primary && styles.actionPrimary]}
      testID={testID}
      accessibilityLabel={label}
    >
      <Icon icon={icon} size={24} color={primary ? 'onPrimary' : 'primary'} />
      <Text variant="label.md" color={primary ? 'onPrimary' : 'textPrimary'} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  flex: { flex: 1, gap: 2 },
  top: { marginTop: space[3] },
  tiles: { flexDirection: 'row', gap: space[3] },
  list: { gap: space[3] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  action: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 72,
    padding: space[4],
    gap: space[2],
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  actionPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  prRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48 },
  trophy: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  live: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingError: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[2] },
});
