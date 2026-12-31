import type { DashboardSummary, FoodDay, Meal, WorkoutPlan } from '@fito/shared';
import { addLocalDays } from '@fito/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { meStore, useMe } from '@/lib/account/me';
import { describeError } from '@/lib/api/errors';
import { useSession } from '@/lib/auth/useSession';
import { formatLongDate, toLocalDate } from '@/lib/dates';
import { diaryStore, useFoodDay } from '@/lib/nutrition/diary';
import { foodActions } from '@/lib/nutrition/foods';
import { diaryToday } from '@/lib/nutrition/today';
import { useActiveWorkout } from '@/lib/training/active-workout';
import { trainingApi } from '@/lib/training/api';
import { keys, trainingCache, useQuery, type QueryState } from '@/lib/training/cache';
import { IMPERIAL, METRIC, useBodyProgress, useTrainingProgress } from '@/features/progress';
import { planDayInput, startWorkoutFlow } from '@/features/training';
import { useWeightUnit } from '@/features/training/hooks';
import { useConfirm } from '@/ui';
import {
  bodyView,
  firstName,
  initialsOf,
  mealCards,
  nutritionView,
  weekView,
  workoutStatus,
  type MealCard,
  type Section,
  type WeekView,
} from '../home-model';
import { useDashboardSummary } from '../useDashboardSummary';
import { DashboardView, type HomeActions, type HomeData } from './DashboardView';

/** A cached query as a Home section. */
function fromQuery<T, U>(
  state: QueryState<T>,
  reload: () => Promise<void>,
  map: (data: T) => U,
): Section<U> {
  if (state.status === 'ready') return { status: 'ready', data: map(state.data) };
  if (state.status === 'error')
    return {
      status: 'error',
      message: state.message,
      offline: state.offline,
      onRetry: () => void reload(),
    };
  return { status: 'loading' };
}

export function HomeScreen() {
  const router = useRouter();
  const session = useSession();
  const signedIn = session.status === 'signedIn';
  const [now, setNow] = useState(() => new Date());
  const me = useMe();
  const preview = useDashboardSummary(now);
  const unit = useWeightUnit();
  const workout = useActiveWorkout();

  useEffect(() => {
    if (signedIn && me.status === 'idle') void meStore.load();
  }, [signedIn, me.status]);

  const timeZone = me.status === 'ready' ? me.me.profile?.timeZone : null;
  const today = diaryToday(timeZone, now);
  const day = useFoodDay(today);
  const training = useQuery(keys.summary, () => trainingApi.summary(), { enabled: signedIn });
  const planId =
    training.state.status === 'ready' ? (training.state.data.activePlan?.id ?? null) : null;
  const plan = useQuery<WorkoutPlan>(
    keys.plan(planId ?? 'none'),
    () => trainingApi.getPlan(planId ?? ''),
    { enabled: signedIn && !!planId },
  );
  const body = useBodyProgress();
  const trainingProgress = useTrainingProgress();
  const [starting, setStarting] = useState(false);
  const [deletingMeal, setDeletingMeal] = useState<Meal | null>(null);
  const { confirm, dialog } = useConfirm();

  // Refresh what changes during the day each time Home is shown (after a scan or a workout),
  // and roll the date over when the app was left open past midnight.
  const reloadTraining = training.reload;
  useFocusEffect(
    useCallback(() => {
      setNow((prev) => (toLocalDate(prev) === toLocalDate(new Date()) ? prev : new Date()));
      if (signedIn) {
        void diaryStore.load(today);
        void reloadTraining();
      }
    }, [signedIn, today, reloadTraining]),
  );

  const openSession = () => router.push('/training/session');

  /** Resume the running workout, start today's plan day, or open Train to pick one. */
  const startWorkout = async () => {
    if (workout.active) return openSession();
    const summary = training.state.status === 'ready' ? training.state.data : null;
    const next = summary?.activePlan?.nextDay;
    if (!planId || !next) return router.navigate('/train');
    let state = trainingCache.get<WorkoutPlan>(keys.plan(planId));
    if (state.status !== 'ready') {
      setStarting(true);
      await plan.reload();
      setStarting(false);
      state = trainingCache.get<WorkoutPlan>(keys.plan(planId));
    }
    if (state.status !== 'ready') return router.navigate('/train');
    startWorkoutFlow(planDayInput(state.data, next.index), unit, openSession);
  };

  /** Deletes the meal's foods one by one; on a failure the ones already gone stay gone. */
  const deleteMeal = async (meal: MealCard) => {
    setDeletingMeal(meal.meal);
    let day: FoodDay | null = null;
    try {
      for (const entry of meal.entries) day = await diaryStore.deleteEntry(entry.id);
    } catch (error) {
      Alert.alert("Couldn't delete", describeError(error));
    } finally {
      if (day) foodActions.diaryChanged(day);
      setDeletingMeal(null);
    }
  };

  const confirmDeleteMeal = (meal: MealCard) => {
    const only = meal.entries.length === 1 ? meal.entries[0] : undefined;
    void confirm({
      title: `Delete ${meal.label}?`,
      message: only
        ? `${only.name} will be removed from today.`
        : `All ${meal.entries.length} foods in ${meal.label.toLowerCase()} will be removed from today.`,
      confirmLabel: 'Delete',
      testID: 'home-delete-meal-dialog',
    }).then((confirmed) => {
      if (confirmed) void deleteMeal(meal);
    });
  };

  /** One food opens its own edit screen; a meal of several opens the diary to pick one. */
  const editMeal = (meal: MealCard) => {
    const only = meal.entries.length === 1 ? meal.entries[0] : undefined;
    if (only)
      router.push({ pathname: '/food/entry', params: { id: only.id, date: only.localDate } });
    else router.navigate('/nutrition');
  };

  if (!signedIn) {
    const data = preview.summary ? previewHomeData(preview.summary, now) : emptyHomeData(now);
    return (
      <DashboardView
        data={data}
        actions={{
          onOpenNutrition: () => router.navigate('/nutrition'),
          onStartWorkout: () => router.navigate('/train'),
          onStartEmptyWorkout: () => router.navigate('/train'),
          onOpenPlans: () => router.navigate('/train'),
          onOpenTraining: () => router.navigate('/train'),
          onLogWeight: () => router.navigate('/progress'),
          onOpenGoal: () => router.navigate('/progress'),
          onOpenProgress: () => router.navigate('/progress'),
        }}
      />
    );
  }

  const ready = me.status === 'ready' ? me.me : null;
  const target = ready?.fitness?.trainingDaysPerWeek ?? null;
  const units = ready?.preferences.units === 'imperial' ? IMPERIAL : METRIC;

  const nutrition: HomeData['nutrition'] =
    me.status === 'error'
      ? { status: 'error', message: me.message, offline: false, onRetry: () => void meStore.load() }
      : !ready
        ? { status: 'loading' }
        : !ready.targets
          ? { status: 'ready', data: nutritionView(null, null) }
          : day.status === 'ready'
            ? { status: 'ready', data: nutritionView(ready.targets, day.day.totals) }
            : day.status === 'error'
              ? {
                  status: 'error',
                  message: day.message,
                  offline: false,
                  onRetry: () => void diaryStore.load(today),
                }
              : { status: 'loading' };

  // Meals wait for the profile so the diary day is the profile's own "today".
  const meals: HomeData['meals'] =
    !ready && me.status !== 'error'
      ? { status: 'loading' }
      : day.status === 'ready'
        ? { status: 'ready', data: mealCards(day.day) }
        : day.status === 'error'
          ? {
              status: 'error',
              message: day.message,
              offline: false,
              onRetry: () => void diaryStore.load(today),
            }
          : { status: 'loading' };

  const active = workout.active
    ? { name: workout.active.name, startedAt: workout.active.startedAt }
    : null;
  const workoutSection: HomeData['workout'] =
    active && training.state.status !== 'ready'
      ? // The running workout lives on this phone, so it shows even offline.
        {
          status: 'ready',
          data: {
            status: { kind: 'in_progress', ...active },
            week: { sessions: 0, target },
          },
        }
      : fromQuery(training.state, training.reload, (s) => ({
          status: workoutStatus(s, active),
          week: { sessions: s.thisWeek.sessions, target },
        }));

  const progressData =
    trainingProgress.state.status === 'ready' ? trainingProgress.state.data : null;
  const weekSection: Section<WeekView> = fromQuery(training.state, training.reload, (s) =>
    weekView(s, target, progressData),
  );

  const data: HomeData = {
    dateLabel: formatLongDate(now),
    name: firstName(ready?.profile?.displayName),
    initials: initialsOf(ready?.profile?.displayName, ready?.user.email),
    streakWeeks: training.state.status === 'ready' ? training.state.data.streakWeeks : 0,
    units,
    goal: ready?.fitness?.goal ?? null,
    nutrition,
    meals,
    workout: workoutSection,
    body: fromQuery(body.state, body.reload, bodyView),
    week: weekSection,
  };

  const actions: HomeActions = {
    onOpenNutrition: () => router.navigate('/nutrition'),
    onScanFood: () => router.push('/scan/food'),
    onLogFood: () => router.push('/food/search'),
    onStartWorkout: () => void startWorkout(),
    onStartEmptyWorkout: () => startWorkoutFlow({ name: 'Workout' }, unit, openSession),
    onOpenPlans: () => router.push('/training/plans'),
    onOpenTraining: () => router.navigate('/train'),
    onLogWeight: () => router.push('/progress/log'),
    onOpenGoal: () => router.push('/progress/goal'),
    onOpenProgress: () => router.navigate('/progress'),
    onOpenProfile: () => router.navigate('/profile'),
    onSetTargets: () => router.push('/edit-profile'),
    onChangeGoal: () => router.push('/edit-profile'),
    onEditMeal: editMeal,
    onDeleteMeal: confirmDeleteMeal,
    deletingMeal,
    startingWorkout: starting,
  };

  return (
    <>
      <DashboardView data={data} actions={actions} />
      {dialog}
    </>
  );
}

/** Release builds without an account (never normally reachable): honest empty sections. */
function emptyHomeData(now: Date): HomeData {
  const notSignedIn = {
    status: 'error' as const,
    message: 'Sign in to see your own data here.',
    offline: false,
    onRetry: () => undefined,
  };
  return {
    dateLabel: formatLongDate(now),
    name: null,
    initials: 'F',
    streakWeeks: 0,
    units: METRIC,
    goal: null,
    nutrition: notSignedIn,
    meals: notSignedIn,
    workout: notSignedIn,
    body: notSignedIn,
    week: notSignedIn,
  };
}

/** The development-only design preview in Home's own shape. Labelled on screen. */
export function previewHomeData(summary: DashboardSummary, now: Date): HomeData {
  const today = summary.localDate;
  const activeDays = summary.week.filter((d) => d.trained).length;
  return {
    dateLabel: formatLongDate(now),
    name: null,
    initials: 'F',
    streakWeeks: 0,
    units: METRIC,
    goal: null,
    preview: true,
    // The preview has no diary entries: Home shows the honest empty state.
    meals: { status: 'ready', data: [] },
    nutrition: {
      status: 'ready',
      data: {
        targetKcal: summary.nutrition.targetKcal,
        consumedKcal: summary.nutrition.consumedKcal,
        protein: {
          consumed: summary.nutrition.protein.consumedG,
          target: summary.nutrition.protein.targetG,
        },
        carbs: {
          consumed: summary.nutrition.carbs.consumedG,
          target: summary.nutrition.carbs.targetG,
        },
        fat: { consumed: summary.nutrition.fat.consumedG, target: summary.nutrition.fat.targetG },
      },
    },
    workout: {
      status: 'ready',
      data: {
        status: summary.todayWorkout
          ? {
              kind: 'planned',
              planName: 'Preview plan',
              day: {
                name: summary.todayWorkout.name,
                muscles: summary.todayWorkout.focus,
                exerciseCount: summary.todayWorkout.exerciseCount,
                estimatedMinutes: summary.todayWorkout.estimatedMinutes,
              },
            }
          : { kind: 'no_plan' },
        week: { sessions: activeDays, target: null },
      },
    },
    body: {
      status: 'ready',
      data: summary.bodyWeight
        ? {
            latest: { kg: summary.bodyWeight.currentKg, localDate: today },
            change: { kg: summary.bodyWeight.change30dKg, fromDate: addLocalDays(today, -30) },
            goal: null,
            trend: [],
          }
        : { latest: null, change: null, goal: null, trend: [] },
    },
    week: {
      status: 'ready',
      data: {
        today,
        days: summary.week.map((d) => ({
          localDate: d.localDate,
          trained: d.trained,
          isToday: d.localDate === today,
          isFuture: d.localDate > today,
        })),
        sessions: activeDays,
        activeDays,
        target: null,
        volumeKg: summary.weeklyVolumeKg,
        durationSec: 0,
        streakWeeks: 0,
        consistency: null,
      },
    },
  };
}
