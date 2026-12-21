import type { WorkoutPlan } from '@fito/shared';
import { Alert } from 'react-native';
import { activeWorkoutStore, type ActiveWorkoutStore } from '@/lib/training/active-workout';
import type { WeightUnit } from '@/lib/training/workout';

/**
 * Starts a workout unless one is already running, in which case the user is asked to resume it.
 * Returns true when the caller should open the workout screen.
 */
export function startWorkoutFlow(
  input: Parameters<ActiveWorkoutStore['start']>[0],
  unit: WeightUnit,
  openSession: () => void,
  store: ActiveWorkoutStore = activeWorkoutStore,
): void {
  const state = store.getState();
  if (state.status !== 'ready') return;
  if (state.active) {
    Alert.alert(
      'A workout is in progress',
      `Finish or discard "${state.active.name}" before starting another.`,
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Resume it', onPress: openSession },
      ],
    );
    return;
  }
  store.start(input, unit);
  openSession();
}

export function planDayInput(plan: WorkoutPlan, dayIndex: number) {
  const day = plan.days[dayIndex] ?? plan.days[0];
  return {
    name: day?.name ?? plan.name,
    planId: plan.id,
    planDayIndex: day?.index ?? 0,
    exercises: day?.exercises ?? [],
  };
}
