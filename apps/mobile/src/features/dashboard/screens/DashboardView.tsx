import type { FitnessGoal, Meal } from '@fito/shared';
import { Eye, Utensils } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { motion, space } from '@/theme';
import { Badge, Screen, SectionHeader } from '@/ui';
import type { BodyUnits } from '@/features/progress';
import { BodyProgressCard } from '../components/BodyProgressCard';
import { DailyGoalsCard } from '../components/DailyGoalsCard';
import { DailyOverviewCard } from '../components/DailyOverviewCard';
import { HomeHeader } from '../components/HomeHeader';
import { MacroCards } from '../components/MacroCards';
import { QuickActions } from '../components/QuickActions';
import { ScanFoodCard } from '../components/ScanFoodCard';
import { SectionStatus } from '../components/SectionStatus';
import { TodayMeals } from '../components/TodayMeals';
import { WeeklyActivityCard } from '../components/WeeklyActivityCard';
import { WorkoutCard } from '../components/WorkoutCard';
import type {
  BodyView,
  MealCard,
  NutritionView,
  Section,
  WeekView,
  WorkoutStatus,
} from '../home-model';

/** Everything Home shows, each section with its own loading and error state. */
export interface HomeData {
  dateLabel: string;
  /** First name from the profile. */
  name: string | null;
  initials: string;
  streakWeeks: number;
  units: BodyUnits;
  /** The account's fitness goal, for the goal chip. */
  goal: FitnessGoal | null;
  nutrition: Section<NutritionView>;
  /** Today's logged meals, from the same diary day as the calories. */
  meals: Section<MealCard[]>;
  workout: Section<{ status: WorkoutStatus; week: { sessions: number; target: number | null } }>;
  body: Section<BodyView>;
  week: Section<WeekView>;
  /** The development-only design preview (no account). */
  preview?: boolean;
}

export interface HomeActions {
  onOpenNutrition: () => void;
  /** Opens the AI food scanner. Signed-in accounts only. */
  onScanFood?: () => void;
  /** Opens food search to log a meal. Signed-in accounts only; else the diary opens. */
  onLogFood?: () => void;
  onStartWorkout: () => void;
  onStartEmptyWorkout: () => void;
  onOpenPlans: () => void;
  onOpenTraining: () => void;
  onLogWeight: () => void;
  onOpenGoal: () => void;
  onOpenProgress: () => void;
  onOpenProfile?: () => void;
  onSetTargets?: () => void;
  /** Opens the profile answers, where the goal is changed. */
  onChangeGoal?: () => void;
  onEditMeal?: (meal: MealCard) => void;
  /** Asks, then deletes every food in the meal. */
  onDeleteMeal?: (meal: MealCard) => void;
  /** The meal being deleted, if any. */
  deletingMeal?: Meal | null;
  /** True while today's plan loads after "Start workout". */
  startingWorkout?: boolean;
}

const OFFLINE = {
  nutrition:
    "You're offline, so today's diary can't load. Meals you scanned are safe on your account.",
  workout:
    'Connect to the internet to see your training. Workouts you log are saved on this phone and upload later.',
  body: 'Connect to the internet to see your weight trend. Nothing you logged is lost.',
  meals: "You're offline, so today's meals can't load. Nothing you logged is lost.",
};

/** Sections rise in once, in reading order; nothing loops. Off under Reduce Motion. */
function Rise({ i, children }: { i: number; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(motion.slow).delay(50 * i)}
    >
      {children}
    </Animated.View>
  );
}

export function DashboardView({ data, actions }: { data: HomeData; actions: HomeActions }) {
  const nutrition = data.nutrition.status === 'ready' ? data.nutrition.data : null;
  const workouts = data.workout.status === 'ready' ? data.workout.data.week : null;
  const logFood = actions.onLogFood ?? actions.onOpenNutrition;
  return (
    <Screen testID="dashboard">
      <Rise i={0}>
        <HomeHeader
          name={data.name}
          initials={data.initials}
          streakWeeks={data.streakWeeks}
          goal={data.goal}
          onOpenProfile={actions.onOpenProfile}
          onChangeGoal={actions.onChangeGoal}
        />
      </Rise>

      {__DEV__ && data.preview ? (
        <Badge
          tone="warning"
          icon={Eye}
          label="Preview data · development build"
          testID="preview-badge"
        />
      ) : null}

      <Rise i={1}>
        <SectionStatus
          section={data.nutrition}
          loadingLabel="Loading today's nutrition…"
          offlineMessage={OFFLINE.nutrition}
          testID="nutrition"
        >
          {(n) => (
            <View style={styles.stack}>
              <DailyOverviewCard
                nutrition={n}
                dateLabel={data.dateLabel}
                onPress={actions.onOpenNutrition}
                onSetTargets={actions.onSetTargets}
              />
              {n.targetKcal !== null ? <MacroCards nutrition={n} /> : null}
            </View>
          )}
        </SectionStatus>
      </Rise>

      {actions.onScanFood ? (
        <Rise i={2}>
          <ScanFoodCard onPress={actions.onScanFood} testID="home-scan" />
        </Rise>
      ) : null}

      <Rise i={3}>
        <SectionHeader
          title="Today's Meals"
          icon={Utensils}
          actionLabel="View All"
          actionArrow
          onAction={actions.onOpenNutrition}
          testID="meals-view-all"
        />
      </Rise>
      <Rise i={3}>
        <SectionStatus
          section={data.meals}
          loadingLabel="Loading today's meals…"
          offlineMessage={OFFLINE.meals}
          testID="meals"
        >
          {(meals) => (
            <TodayMeals
              meals={meals}
              onEdit={actions.onEditMeal}
              onDelete={actions.onDeleteMeal}
              deleting={actions.deletingMeal}
              onLogFood={logFood}
            />
          )}
        </SectionStatus>
      </Rise>

      <Rise i={4}>
        <DailyGoalsCard nutrition={nutrition} workouts={workouts} />
      </Rise>

      <Rise i={5}>
        <SectionHeader title="Workout" actionLabel="Train" onAction={actions.onOpenTraining} />
      </Rise>
      <Rise i={5}>
        <SectionStatus
          section={data.workout}
          loadingLabel="Loading today's workout…"
          offlineMessage={OFFLINE.workout}
          testID="workout"
        >
          {(workout) => (
            <WorkoutCard
              status={workout.status}
              week={workout.week}
              weightUnit={data.units.mass}
              onStart={actions.onStartWorkout}
              onStartEmpty={actions.onStartEmptyWorkout}
              onOpenPlans={actions.onOpenPlans}
              onOpenTraining={actions.onOpenTraining}
              starting={actions.startingWorkout}
            />
          )}
        </SectionStatus>
      </Rise>

      <Rise i={6}>
        <SectionHeader title="Body progress" actionLabel="Log" onAction={actions.onLogWeight} />
      </Rise>
      <Rise i={6}>
        <SectionStatus
          section={data.body}
          loadingLabel="Loading your weight…"
          offlineMessage={OFFLINE.body}
          testID="body"
        >
          {(body) => (
            <BodyProgressCard
              body={body}
              units={data.units}
              onLogWeight={actions.onLogWeight}
              onOpenGoal={actions.onOpenGoal}
              onOpenProgress={actions.onOpenProgress}
            />
          )}
        </SectionStatus>
      </Rise>

      <Rise i={7}>
        <SectionHeader
          title="Weekly activity"
          actionLabel="Progress"
          onAction={actions.onOpenProgress}
        />
      </Rise>
      <Rise i={7}>
        <SectionStatus
          section={data.week}
          loadingLabel="Loading your week…"
          offlineMessage={OFFLINE.workout}
          testID="week"
        >
          {(week) => (
            <WeeklyActivityCard week={week} units={data.units} onPress={actions.onOpenProgress} />
          )}
        </SectionStatus>
      </Rise>

      <Rise i={8}>
        <SectionHeader title="Quick actions" />
      </Rise>
      <Rise i={8}>
        <QuickActions
          onLogFood={logFood}
          onStartWorkout={actions.onStartWorkout}
          onAddWeight={actions.onLogWeight}
          onViewProgress={actions.onOpenProgress}
        />
      </Rise>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
});
