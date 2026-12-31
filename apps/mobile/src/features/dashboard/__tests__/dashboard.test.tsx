import {
  calculateNutritionTargets,
  dashboardSummarySchema,
  type BodyProgress,
  type FoodDay,
  type FoodLogEntry,
  type MeResponse,
  type TrainingProgress,
  type TrainingSummary,
  type WorkoutPlan,
} from '@fito/shared';
import { act, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { meStore } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import { diaryStore } from '@/lib/nutrition/diary';
import { createFoodActions } from '@/lib/nutrition/foods';
import type { FoodsApi } from '@/lib/nutrition/foods-api';
import { diaryToday } from '@/lib/nutrition/today';
import { progressCache } from '@/lib/progress/cache';
import { createQueryCache, trainingCache } from '@/lib/training/cache';
import { renderScreen } from '@/test/render';
import {
  DashboardView,
  HomeScreen,
  bodyView,
  calorieMessage,
  durationLabel,
  firstName,
  foodList,
  initialsOf,
  mealCards,
  nutritionView,
  previewHomeData,
  towardsGoal,
  weekView,
  workoutStatus,
  type HomeActions,
  type HomeData,
} from '@/features/dashboard';
import { METRIC } from '@/features/progress';
import { overviewRingSize } from '../components/DailyOverviewCard';
import { heroArtSize } from '../components/HomeHeader';
import { macroCardLayout } from '../components/MacroCards';
import { quickActionColumns } from '../components/QuickActions';
import { mealCardWidth } from '../components/TodayMeals';
import { PREVIEW_PROFILE, buildPreviewSummary } from '../preview-data';
import { selectDashboardData } from '../useDashboardSummary';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

// ---------------------------------------------------------------------------------------------
// Mocks: the router, the session, and every API Home reads. Nothing reaches the network.

const mockRouter = { push: jest.fn(), navigate: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));

const USER_ID = 'a'.repeat(24);
const mockSession = { current: { status: 'signedIn', user: { id: USER_ID } } as object };
jest.mock('@/lib/auth/useSession', () => ({ useSession: () => mockSession.current }));

const mockTraining = { summary: jest.fn(), getPlan: jest.fn() };
jest.mock('@/lib/training/api', () => ({
  trainingApi: {
    summary: () => mockTraining.summary(),
    getPlan: (id: string) => mockTraining.getPlan(id),
  },
}));
const mockProgress = { body: jest.fn(), training: jest.fn() };
jest.mock('@/lib/progress/api', () => ({
  progressApi: {
    body: () => mockProgress.body(),
    training: () => mockProgress.training(),
  },
}));

const mockActive = { current: null as null | { name: string; startedAt: string } };
const mockStart = jest.fn();
jest.mock('@/lib/training/active-workout', () => ({
  useActiveWorkout: () => ({
    status: 'ready',
    active: mockActive.current,
    pending: [],
    syncing: false,
  }),
  activeWorkoutStore: {
    getState: () => ({ status: 'ready', active: mockActive.current, pending: [], syncing: false }),
    start: (...args: unknown[]) => mockStart(...args),
    syncPending: async () => undefined,
  },
}));

// ---------------------------------------------------------------------------------------------
// Fixtures

const NOW = new Date(2026, 11, 19, 9, 15); // Saturday morning
const TODAY = '2026-12-19';
const WEEK = ['14', '15', '16', '17', '18', '19', '20'].map((d) => `2026-12-${d}`);

const TARGETS = {
  effectiveFrom: TODAY,
  method: 'calculated' as const,
  kcal: 2650,
  proteinG: 160,
  carbsG: 320,
  fatG: 74,
  inputs: { weightKg: 80, bmr: 1790, tdee: 2410, goalAdjustmentPct: 10, flooredToMinimum: false },
};

const ME: MeResponse = {
  user: {
    id: USER_ID,
    email: 'ada@example.com',
    emailVerified: true,
    onboardingCompleted: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  profile: {
    displayName: 'Ada Lovelace',
    ageYears: 29,
    sex: 'female',
    heightCm: 168,
    weightKg: 64.5,
    timeZone: 'Asia/Kolkata',
  },
  fitness: { trainingDaysPerWeek: 4 } as MeResponse['fitness'],
  diet: null,
  preferences: { units: 'metric' },
  consents: { healthData: { grantedAt: '2026-12-01T00:00:00.000Z', policyVersion: '2026-12' } },
  targets: TARGETS,
};

const SUMMARY: TrainingSummary = {
  localDate: TODAY,
  week: WEEK.map((localDate) => ({
    localDate,
    trained: localDate === '2026-12-15' || localDate === '2026-12-17',
    volumeKg: 0,
  })),
  thisWeek: { sessions: 2, volumeKg: 9100, sets: 36, durationSec: 6300 },
  streakWeeks: 3,
  totals: { sessions: 20 },
  activePlan: {
    id: 'p'.repeat(24),
    name: 'Push Pull Legs',
    dayCount: 3,
    nextDay: {
      index: 1,
      name: 'Pull day',
      exerciseCount: 6,
      estimatedMinutes: 55,
      muscles: ['Back', 'Biceps'],
    },
  },
  recentSessions: [
    {
      id: 's'.repeat(24),
      name: 'Push day',
      localDate: '2026-12-17',
      startedAt: '2026-12-17T12:00:00.000Z',
      durationSec: 3300,
      totalVolumeKg: 4600,
      totalSets: 18,
      exerciseNames: ['Bench press'],
      exerciseCount: 5,
      prCount: 0,
    },
  ],
  recentPrs: [],
};

const PLAN = {
  id: 'p'.repeat(24),
  name: 'Push Pull Legs',
  days: [
    { index: 0, name: 'Push day', exercises: [] },
    { index: 1, name: 'Pull day', exercises: [{ exerciseId: 'barbell-row' }] },
  ],
} as unknown as WorkoutPlan;

const BODY: BodyProgress = {
  localDate: TODAY,
  weight: [
    { localDate: '2026-11-10', value: 67 },
    { localDate: '2026-11-19', value: 66.4 },
    { localDate: '2026-12-05', value: 65.3 },
    { localDate: '2026-12-19', value: 64.5 },
  ],
  bodyFatPct: [],
  measurements: { chest: [], waist: [], hips: [], arms: [], thighs: [], calves: [] },
  goal: {
    targetKg: 60,
    startKg: 67,
    startDate: '2026-11-10',
    currentKg: 64.5,
    direction: 'lose',
    progressPct: 35.7,
    remainingKg: 4.5,
    reachedOn: null,
    milestones: [],
  },
};

const PROGRESS = {
  weeklyTarget: 4,
  consistency: { weeks: 12, weeksTrained: 10, weeksOnTarget: 7, pct: 58 },
} as TrainingProgress;

const FOOD_DAY: FoodDay = {
  // The diary day Home asks for: today in the profile's time zone.
  date: diaryToday('Asia/Kolkata', NOW),
  totals: { kcal: 650, proteinG: 40, carbsG: 70, fatG: 20, fiberG: 9 },
  meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
};

function entry(id: string, meal: FoodLogEntry['meal'], name: string, kcal: number): FoodLogEntry {
  return {
    id,
    localDate: FOOD_DAY.date,
    meal,
    name,
    grams: 100,
    nutrients: { kcal, proteinG: 10, carbsG: 20, fatG: 5, fiberG: 1 },
    source: 'manual',
    confidenceLevel: null,
    loggedAt: '2026-12-19T04:00:00.000Z',
    food: { source: 'catalog', id },
    portion: null,
  };
}

const OATS = entry('e1', 'breakfast', 'Oats', 150);
const DAL = entry('e2', 'lunch', 'Dal', 180);
const RICE = entry('e3', 'lunch', 'Rice', 200.4);
const SABZI = entry('e4', 'lunch', 'Sabzi', 120);

/** The same 650 kcal as FOOD_DAY, with the foods that make it up. */
const LOGGED_DAY: FoodDay = {
  ...FOOD_DAY,
  meals: { breakfast: [OATS], lunch: [DAL, RICE, SABZI], dinner: [], snack: [] },
};

// ---------------------------------------------------------------------------------------------
// Pure model

describe('dashboard data source', () => {
  it('builds a preview that satisfies the shared contract, with calculator-derived targets', () => {
    const summary = buildPreviewSummary(NOW);
    expect(dashboardSummarySchema.safeParse(summary).success).toBe(true);
    const targets = calculateNutritionTargets(PREVIEW_PROFILE);
    expect(summary.nutrition.targetKcal).toBe(targets.kcal);
    expect(summary.nutrition.protein.targetG).toBe(targets.proteinG);
  });

  it('never marks today or future days as trained in the preview', () => {
    const week = buildPreviewSummary(new Date(2026, 11, 14)).week; // a Monday
    expect(week.every((d) => !d.trained)).toBe(true);
  });

  it('uses preview data only when a development preview builder is present', () => {
    // Jest runs with __DEV__ = true, so the default builder is the development preview.
    expect(selectDashboardData(NOW).source).toBe('preview');
    expect(selectDashboardData(NOW, buildPreviewSummary).source).toBe('preview');
    // Release builds compile the builder to null (see useDashboardSummary.ts).
    expect(selectDashboardData(NOW, null)).toEqual({ summary: null, source: 'none' });
  });
});

describe('home model', () => {
  it('builds the nutrition view from targets and the diary, rounding grams', () => {
    expect(nutritionView(TARGETS, null)).toEqual({
      targetKcal: 2650,
      consumedKcal: 0,
      protein: { consumed: 0, target: 160 },
      carbs: { consumed: 0, target: 320 },
      fat: { consumed: 0, target: 74 },
    });
    const v = nutritionView(TARGETS, { kcal: 650.4, proteinG: 40.6, carbsG: 70, fatG: 20 });
    expect(v.consumedKcal).toBe(650);
    expect(v.protein.consumed).toBe(41);
    expect(nutritionView(null, null).targetKcal).toBeNull();
  });

  it("works out today's workout: running, done, planned or no plan", () => {
    const running = { name: 'Legs', startedAt: '2026-12-19T03:00:00.000Z' };
    expect(workoutStatus(SUMMARY, running)).toEqual({ kind: 'in_progress', ...running });
    expect(workoutStatus(SUMMARY, null)).toMatchObject({
      kind: 'planned',
      planName: 'Push Pull Legs',
      day: { name: 'Pull day', exerciseCount: 6, estimatedMinutes: 55 },
    });
    expect(workoutStatus({ ...SUMMARY, activePlan: null }, null)).toEqual({ kind: 'no_plan' });

    const first = SUMMARY.recentSessions[0];
    if (!first) throw new Error('fixture');
    const twoToday = {
      ...SUMMARY,
      recentSessions: [
        { ...first, localDate: TODAY, durationSec: 1800, totalVolumeKg: 1000, totalSets: 6 },
        { ...first, id: 't'.repeat(24), localDate: TODAY, durationSec: 1200, totalSets: 4 },
      ],
    };
    expect(workoutStatus(twoToday, null)).toMatchObject({
      kind: 'done',
      name: '2 workouts',
      durationSec: 3000,
      volumeKg: 5600,
      sets: 10,
      next: { name: 'Pull day' },
    });
  });

  it('summarises the week, preferring the analytics target and adding consistency', () => {
    const w = weekView(SUMMARY, 3, PROGRESS);
    expect(w.sessions).toBe(2);
    expect(w.activeDays).toBe(2);
    expect(w.target).toBe(4);
    expect(w.consistency).toEqual({ pct: 58, weeksOnTarget: 7, weeksTrained: 10, weeks: 12 });
    expect(w.days.find((d) => d.isToday)?.localDate).toBe(TODAY);
    expect(w.days.filter((d) => d.isFuture).map((d) => d.localDate)).toEqual(['2026-12-20']);
    const noAnalytics = weekView(SUMMARY, 3, null);
    expect(noAnalytics.target).toBe(3);
    expect(noAnalytics.consistency).toBeNull();
  });

  it('reads the latest weight, the 30-day change and the goal', () => {
    const v = bodyView(BODY);
    expect(v.latest).toEqual({ kg: 64.5, localDate: TODAY });
    expect(v.change).toEqual({ kg: -1.9, fromDate: '2026-11-19' });
    expect(v.goal).toMatchObject({ targetKg: 60, remainingKg: 4.5, reached: false });
    expect(v.trend).toEqual([67, 66.4, 65.3, 64.5]);
    expect(towardsGoal(v)).toBe(true);
    expect(towardsGoal({ ...v, goal: { ...(v.goal ?? never()), direction: 'gain' } })).toBe(false);
    const empty = bodyView({ ...BODY, weight: [], goal: null });
    expect(empty).toEqual({ latest: null, change: null, goal: null, trend: [] });
    expect(towardsGoal(empty)).toBeNull();
  });

  it('turns logged food into meal cards, in diary order, skipping empty meals', () => {
    expect(mealCards(FOOD_DAY)).toEqual([]);
    const cards = mealCards(LOGGED_DAY);
    expect(cards.map((c) => c.meal)).toEqual(['breakfast', 'lunch']);
    expect(cards[1]).toMatchObject({ label: 'Lunch', kcal: 500, foods: 'Dal + Rice + Sabzi' });
    expect(cards[1]?.entries.map((e) => e.id)).toEqual(['e2', 'e3', 'e4']);
    expect(foodList(['A', 'B', 'C', 'D', 'E'])).toBe('A + B + C + 2 more');
  });

  it('words the calorie message from what was actually eaten', () => {
    expect(calorieMessage(0, 2650)).toEqual({
      tone: 'neutral',
      text: 'Log your first meal to get started.',
    });
    expect(calorieMessage(400, 2650).text).toBe('Good start. Keep fuelling up!');
    expect(calorieMessage(1240, 2700).text).toBe('Great progress!');
    expect(calorieMessage(2300, 2650).text).toBe('Almost there. Nice work!');
    expect(calorieMessage(2700, 2650)).toEqual({ tone: 'positive', text: 'On target. Well done!' });
    expect(calorieMessage(3100, 2650).tone).toBe('over');
    expect(calorieMessage(500, 0).tone).toBe('neutral');
  });

  it('greets by first name', () => {
    expect(firstName('Ada Lovelace')).toBe('Ada');
    expect(firstName('  priya ')).toBe('priya');
    expect(firstName('')).toBeNull();
    expect(firstName(null)).toBeNull();
  });

  it('makes initials and durations', () => {
    expect(initialsOf('Ada Lovelace')).toBe('AL');
    expect(initialsOf('  priya  ')).toBe('P');
    expect(initialsOf(null, 'zed@example.com')).toBe('Z');
    expect(initialsOf(null, null)).toBe('F');
    expect(durationLabel(3300)).toBe('55 min');
    expect(durationLabel(3900)).toBe('1 h 05 min');
  });

  it('adapts to screen width', () => {
    expect(overviewRingSize(320)).toBe(128);
    expect(overviewRingSize(412)).toBe(164);
    expect(overviewRingSize(900)).toBe(176);
    expect(quickActionColumns(320)).toBe(2);
    expect(quickActionColumns(360)).toBe(4);
    // Macro cards stack the ring over the grams on narrow phones.
    expect(macroCardLayout(320)).toBe('stacked');
    expect(macroCardLayout(360)).toBe('stacked');
    expect(macroCardLayout(412)).toBe('row');
    // One meal fills the width; several leave the next card peeking in.
    expect(mealCardWidth(360, 1)).toBe(320);
    expect(mealCardWidth(360, 3)).toBe(280);
    expect(heroArtSize(320)).toBe(96);
    expect(heroArtSize(900)).toBe(148);
  });
});

function never(): never {
  throw new Error('unreachable');
}

// ---------------------------------------------------------------------------------------------
// DashboardView

function actions(): jest.Mocked<Required<Omit<HomeActions, 'startingWorkout' | 'deletingMeal'>>> {
  return {
    onOpenNutrition: jest.fn(),
    onScanFood: jest.fn(),
    onLogFood: jest.fn(),
    onStartWorkout: jest.fn(),
    onStartEmptyWorkout: jest.fn(),
    onOpenPlans: jest.fn(),
    onOpenTraining: jest.fn(),
    onLogWeight: jest.fn(),
    onOpenGoal: jest.fn(),
    onOpenProgress: jest.fn(),
    onOpenProfile: jest.fn(),
    onSetTargets: jest.fn(),
    onChangeGoal: jest.fn(),
    onEditMeal: jest.fn(),
    onDeleteMeal: jest.fn(),
  };
}

function accountData(overrides: Partial<HomeData> = {}): HomeData {
  return {
    dateLabel: 'Saturday, 19 Dec',
    name: 'Ada',
    initials: 'AL',
    streakWeeks: 3,
    units: METRIC,
    goal: 'build_muscle',
    nutrition: { status: 'ready', data: nutritionView(TARGETS, FOOD_DAY.totals) },
    meals: { status: 'ready', data: mealCards(LOGGED_DAY) },
    workout: {
      status: 'ready',
      data: { status: workoutStatus(SUMMARY, null), week: { sessions: 2, target: 4 } },
    },
    body: { status: 'ready', data: bodyView(BODY) },
    week: { status: 'ready', data: weekView(SUMMARY, 4, PROGRESS) },
    ...overrides,
  };
}

describe('DashboardView', () => {
  it('renders every section from the account data', async () => {
    await renderScreen(<DashboardView data={accountData()} actions={actions()} />);
    expect(screen.getByTestId('home-brand')).toHaveTextContent(
      /FITO.*TRAIN SMART\..*TRANSFORM BETTER\./,
    );
    expect(screen.getByTestId('home-greeting')).toHaveTextContent(/Welcome back,\s*Ada!/);
    expect(screen.getByText('Stay consistent. Reach your goals!')).toBeOnTheScreen();
    expect(screen.getByTestId('home-goal')).toHaveTextContent('Goal: Build muscle');
    expect(screen.getByText('AL')).toBeOnTheScreen();
    expect(screen.getByTestId('home-streak')).toHaveTextContent('3-week training streak');
    expect(screen.queryByTestId('preview-badge')).toBeNull();

    // Calories Today: 650 of 2,650 eaten, 2,000 remaining, and a message from the real ratio.
    expect(screen.getByText('Calories Today')).toBeOnTheScreen();
    expect(screen.getByTestId('home-date')).toHaveTextContent('Saturday, 19 Dec');
    expect(screen.getByTestId('kcal-remaining')).toHaveTextContent('2,000');
    expect(screen.getByText('Remaining')).toBeOnTheScreen();
    expect(screen.getByTestId('kcal-eaten')).toHaveTextContent('650');
    expect(screen.getByTestId('kcal-target')).toHaveTextContent(/2,650/);
    expect(screen.getByTestId('kcal-message')).toHaveTextContent('Good start. Keep fuelling up!');

    // Each macro as its own card: ring percentage, grams eaten and the target.
    expect(screen.getByTestId('macro-protein')).toHaveTextContent(/25%.*40g.*\/ 160g.*Protein/);
    expect(screen.getByTestId('macro-carbs')).toHaveTextContent(/22%.*70g.*\/ 320g.*Carbs/);
    expect(screen.getByTestId('macro-fat')).toHaveTextContent(/27%.*20g.*\/ 74g.*Fats/);

    expect(screen.getByTestId('home-scan')).toHaveTextContent(
      /Scan Your Food.*Get instant nutrition analysis/,
    );

    // Today's meals, from the diary: food names and each meal's own total.
    const lunch = screen.getByTestId('home-meal-lunch');
    expect(lunch).toHaveTextContent(/Lunch.*Dal \+ Rice \+ Sabzi.*500 kcal/);
    expect(screen.getByTestId('home-meal-breakfast-kcal')).toHaveTextContent('150 kcal');
    expect(screen.queryByTestId('home-meal-dinner')).toBeNull();

    // Goals: calories and protein today, workouts this week. No water: FITO doesn't track it.
    expect(screen.getByTestId('goal-calories')).toHaveTextContent(/650 \/ 2,650 kcal/);
    expect(screen.getByTestId('goal-protein')).toHaveTextContent(/40 \/ 160 g/);
    expect(screen.getByTestId('goal-workouts')).toHaveTextContent(/2 \/ 4 this week/);
    expect(screen.queryByText(/water/i)).toBeNull();

    expect(screen.getByTestId('workout-name')).toHaveTextContent('Pull day');
    expect(screen.getByTestId('workout-status')).toHaveTextContent('Planned');
    expect(screen.getByTestId('workout-week')).toHaveTextContent('2 of 4 workouts this week');

    expect(screen.getByTestId('body-latest')).toHaveTextContent('64.5 kg');
    expect(screen.getByTestId('body-change')).toHaveTextContent(/−1\.9 kg.*since 19 Nov/);
    expect(screen.getByTestId('body-goal')).toHaveTextContent(/Goal 60 kg.*36%.*4\.5 kg to go/);

    expect(screen.getByTestId('week-sessions')).toHaveTextContent('2/4');
    expect(screen.getByTestId('week-active-days')).toHaveTextContent('2/7');
    expect(screen.getByTestId('week-consistency')).toHaveTextContent(/58%/);
    expect(screen.getByTestId('week-totals')).toHaveTextContent(
      '9,100 kg lifted · 1 h 45 min trained',
    );
    expect(screen.getByLabelText('Saturday, today: rest')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tuesday: trained')).toBeOnTheScreen();
    expect(screen.getByLabelText('Sunday: coming up')).toBeOnTheScreen();
  });

  it('connects every action to its screen', async () => {
    const a = actions();
    const user = userEvent.setup();
    await renderScreen(<DashboardView data={accountData()} actions={a} />);

    await user.press(screen.getByTestId('daily-overview'));
    await user.press(screen.getByTestId('meals-view-all-action'));
    await user.press(screen.getByTestId('home-goal'));
    await user.press(screen.getByTestId('home-meal-lunch-edit'));
    await user.press(screen.getByTestId('home-meal-breakfast-delete'));
    await user.press(screen.getByTestId('home-scan'));
    await user.press(screen.getByTestId('workout-start'));
    await user.press(screen.getByTestId('body-goal'));
    await user.press(screen.getByTestId('home-avatar'));
    await user.press(screen.getByTestId('quick-food'));
    await user.press(screen.getByTestId('quick-workout'));
    await user.press(screen.getByTestId('quick-weight'));
    await user.press(screen.getByTestId('quick-progress'));
    // The calories card and "View All" both open the Nutrition tab.
    expect(a.onOpenNutrition).toHaveBeenCalledTimes(2);
    expect(a.onChangeGoal).toHaveBeenCalledTimes(1);
    expect(a.onEditMeal).toHaveBeenCalledWith(expect.objectContaining({ meal: 'lunch' }));
    expect(a.onDeleteMeal).toHaveBeenCalledWith(expect.objectContaining({ meal: 'breakfast' }));
    // "Log food" opens food search for signed-in accounts.
    expect(a.onLogFood).toHaveBeenCalledTimes(1);
    expect(a.onScanFood).toHaveBeenCalledTimes(1);
    expect(a.onStartWorkout).toHaveBeenCalledTimes(2);
    expect(a.onOpenGoal).toHaveBeenCalledTimes(1);
    expect(a.onOpenProfile).toHaveBeenCalledTimes(1);
    expect(a.onLogWeight).toHaveBeenCalledTimes(1);
    expect(a.onOpenProgress).toHaveBeenCalledTimes(1);
  });

  it('shows how far over the target, without praise', async () => {
    const data = accountData({
      nutrition: {
        status: 'ready',
        data: nutritionView(TARGETS, { kcal: 2900, proteinG: 0, carbsG: 0, fatG: 0 }),
      },
    });
    await renderScreen(<DashboardView data={data} actions={actions()} />);
    expect(screen.getByText('Over target')).toBeOnTheScreen();
    expect(screen.getByTestId('kcal-remaining')).toHaveTextContent('250');
    expect(screen.getByTestId('kcal-message')).toHaveTextContent(/Over target today/);
  });

  it('asks for targets instead of inventing them', async () => {
    const a = actions();
    const data = accountData({ nutrition: { status: 'ready', data: nutritionView(null, null) } });
    await renderScreen(<DashboardView data={data} actions={a} />);
    expect(screen.getByTestId('overview-no-targets')).toBeOnTheScreen();
    expect(screen.queryByTestId('kcal-remaining')).toBeNull();
    expect(screen.queryByTestId('macro-protein')).toBeNull();
    expect(screen.getByTestId('goal-calories')).toHaveTextContent(/Not set/);
    expect(screen.getByTestId('goal-protein')).toHaveTextContent(/Not set/);
    await userEvent.setup().press(screen.getByText('Set my targets'));
    expect(a.onSetTargets).toHaveBeenCalled();
  });

  it('shows loading for each section, and errors with a retry', async () => {
    const onRetry = jest.fn();
    await renderScreen(
      <DashboardView
        data={accountData({
          nutrition: { status: 'loading' },
          meals: { status: 'loading' },
          workout: { status: 'loading' },
          body: { status: 'loading' },
          week: { status: 'loading' },
        })}
        actions={actions()}
      />,
    );
    expect(screen.getByTestId('nutrition-loading')).toBeOnTheScreen();
    expect(screen.getByTestId('meals-loading')).toBeOnTheScreen();
    // Goals show a dash, never a made-up number, while their data loads.
    expect(screen.getByTestId('goal-calories')).toHaveTextContent(/—/);
    expect(screen.getByTestId('goal-workouts')).toHaveTextContent(/—/);
    expect(screen.getByTestId('workout-loading')).toBeOnTheScreen();
    expect(screen.getByTestId('body-loading')).toBeOnTheScreen();
    expect(screen.getByTestId('week-loading')).toBeOnTheScreen();

    await renderScreen(
      <DashboardView
        data={accountData({
          nutrition: {
            status: 'error',
            message: 'Could not reach the FITO server.',
            offline: false,
            onRetry,
          },
          meals: { status: 'error', message: 'offline', offline: true, onRetry },
          body: { status: 'error', message: 'offline', offline: true, onRetry },
        })}
        actions={actions()}
      />,
    );
    expect(screen.getByText('Could not reach the FITO server.')).toBeOnTheScreen();
    expect(screen.getByText(/see your weight trend/)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByTestId('nutrition-error-retry'));
    await userEvent.setup().press(screen.getByTestId('body-error-retry'));
    expect(screen.getByText(/today's meals can't load/)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByTestId('meals-error-retry'));
    expect(onRetry).toHaveBeenCalledTimes(3);
    // The rest of Home still works.
    expect(screen.getByTestId('workout-card')).toBeOnTheScreen();
  });

  it('handles the empty states of a new account', async () => {
    const a = actions();
    const user = userEvent.setup();
    const fresh: TrainingSummary = {
      ...SUMMARY,
      week: SUMMARY.week.map((d) => ({ ...d, trained: false })),
      thisWeek: { sessions: 0, volumeKg: 0, sets: 0, durationSec: 0 },
      streakWeeks: 0,
      activePlan: null,
      recentSessions: [],
    };
    await renderScreen(
      <DashboardView
        data={accountData({
          streakWeeks: 0,
          goal: null,
          meals: { status: 'ready', data: [] },
          workout: {
            status: 'ready',
            data: { status: workoutStatus(fresh, null), week: { sessions: 0, target: 4 } },
          },
          body: { status: 'ready', data: bodyView({ ...BODY, weight: [], goal: null }) },
          week: { status: 'ready', data: weekView(fresh, 4, null) },
        })}
        actions={a}
      />,
    );
    expect(screen.queryByTestId('home-streak')).toBeNull();
    expect(screen.getByTestId('home-goal')).toHaveTextContent('Choose your goal');
    expect(screen.getByTestId('meals-empty')).toHaveTextContent(/No meals logged yet/);
    expect(screen.getByTestId('goal-workouts')).toHaveTextContent(/0 \/ 4 this week/);
    expect(screen.getByText('No plan for today')).toBeOnTheScreen();
    expect(screen.getByTestId('body-empty')).toBeOnTheScreen();
    expect(screen.getByTestId('week-totals')).toHaveTextContent('Aim for 4 workouts this week.');
    expect(screen.getByTestId('week-consistency')).toHaveTextContent(/after your first weeks/);
    await user.press(screen.getByTestId('workout-start-empty'));
    await user.press(screen.getByTestId('workout-plans'));
    await user.press(screen.getByTestId('body-log-first'));
    await user.press(within(screen.getByTestId('meals-empty')).getByText('Log food'));
    expect(a.onLogFood).toHaveBeenCalledTimes(1);
    expect(a.onStartEmptyWorkout).toHaveBeenCalled();
    expect(a.onOpenPlans).toHaveBeenCalled();
    expect(a.onLogWeight).toHaveBeenCalled();
  });

  it('shows a running workout and a finished one', async () => {
    await renderScreen(
      <DashboardView
        data={accountData({
          workout: {
            status: 'ready',
            data: {
              status: { kind: 'in_progress', name: 'Legs', startedAt: '2026-12-19T03:00:00.000Z' },
              week: { sessions: 2, target: null },
            },
          },
        })}
        actions={actions()}
      />,
    );
    expect(screen.getByTestId('workout-resume')).toBeOnTheScreen();
    expect(screen.getByTestId('workout-status')).toHaveTextContent('In progress');
    expect(screen.getByTestId('workout-week')).toHaveTextContent('2 workouts this week');

    const first = SUMMARY.recentSessions[0] ?? never();
    const done = { ...SUMMARY, recentSessions: [{ ...first, localDate: TODAY }] };
    await renderScreen(
      <DashboardView
        data={accountData({
          units: { mass: 'lb', length: 'in' },
          workout: {
            status: 'ready',
            data: { status: workoutStatus(done, null), week: { sessions: 3, target: 4 } },
          },
        })}
        actions={actions()}
      />,
    );
    expect(screen.getByTestId('workout-status')).toHaveTextContent('Done');
    expect(screen.getByTestId('workout-done-stats')).toHaveTextContent(
      '55 min · 18 sets · 10,141 lb',
    );
    expect(screen.getByText('Next up: Pull day')).toBeOnTheScreen();
  });

  it('labels the development preview and leaves the scanner out', async () => {
    await renderScreen(
      <DashboardView
        data={previewHomeData(buildPreviewSummary(NOW), NOW)}
        actions={{ ...actions(), onScanFood: undefined, onOpenProfile: undefined }}
      />,
    );
    expect(screen.getByTestId('preview-badge')).toBeOnTheScreen();
    expect(screen.getByText('Upper Power')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-scan')).toBeNull();
    expect(screen.queryByTestId('home-avatar')).toBeNull();
    expect(screen.getByTestId('home-greeting')).toHaveTextContent('Welcome back!');
    expect(screen.getByTestId('meals-empty')).toBeOnTheScreen();
  });

  it('shows one wide meal card, and a disabled card while a meal is deleted', async () => {
    await renderScreen(
      <DashboardView
        data={accountData({ meals: { status: 'ready', data: mealCards(LOGGED_DAY).slice(1) } })}
        actions={{ ...actions(), deletingMeal: 'lunch' }}
      />,
    );
    expect(screen.getByTestId('home-meal-lunch-deleting')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-meal-lunch-delete')).toBeNull();
    expect(screen.getByTestId('home-meal-lunch-edit')).toBeDisabled();
  });
});

// ---------------------------------------------------------------------------------------------
// HomeScreen against the (mocked) APIs

describe('HomeScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    trainingCache.invalidate('');
    progressCache.invalidate('');
    mockActive.current = null;
    mockSession.current = { status: 'signedIn', user: { id: USER_ID } };
    meStore.commit(ME);
    jest.spyOn(diaryStore, 'load').mockResolvedValue(undefined);
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    mockTraining.summary.mockResolvedValue(SUMMARY);
    mockTraining.getPlan.mockResolvedValue(PLAN);
    mockProgress.body.mockResolvedValue(BODY);
    mockProgress.training.mockResolvedValue(PROGRESS);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("shows the account's own data in every section", async () => {
    diaryStore.apply(FOOD_DAY);
    await renderScreen(<HomeScreen />);
    expect(await screen.findByTestId('workout-name')).toHaveTextContent('Pull day');
    expect(screen.getByTestId('home-greeting')).toHaveTextContent(/Welcome back,\s*Ada!/);
    expect(screen.getByTestId('kcal-remaining')).toHaveTextContent('2,000');
    expect(screen.getByTestId('meals-empty')).toBeOnTheScreen();
    expect(screen.getByTestId('goal-workouts')).toHaveTextContent(/2 \/ 4 this week/);
    expect(await screen.findByTestId('body-latest')).toHaveTextContent('64.5 kg');
    expect(await screen.findByText('58%')).toBeOnTheScreen();
    expect(screen.queryByTestId('preview-badge')).toBeNull();
  });

  it('updates calories at once when food is logged elsewhere, with no extra request', async () => {
    diaryStore.apply(FOOD_DAY);
    await renderScreen(<HomeScreen />);
    expect(await screen.findByTestId('kcal-eaten')).toHaveTextContent('650');
    const logged: FoodDay = {
      ...FOOD_DAY,
      totals: { kcal: 907, proteinG: 46.8, carbsG: 109.7, fatG: 27.9, fiberG: 17.3 },
    };
    const addEntries = jest.fn(async () => logged);
    const actions = createFoodActions({
      api: { addEntries } as unknown as FoodsApi,
      diary: diaryStore,
      cache: createQueryCache({
        getSession: () => ({ status: 'signedOut' }),
        subscribeSession: () => () => {},
      }),
      progress: progressCache,
    });
    await act(async () => {
      await actions.logFoods({
        localDate: FOOD_DAY.date,
        meal: 'lunch',
        items: [{ food: { source: 'catalog', id: 'roti' }, portion: { unit: 'piece', amount: 2 } }],
      });
    });
    expect(addEntries).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('kcal-eaten')).toHaveTextContent('907');
    expect(screen.getByTestId('kcal-remaining')).toHaveTextContent('1,743');
  });

  it("lists today's meals from the diary, edits a food and deletes a meal", async () => {
    diaryStore.apply(LOGGED_DAY);
    const afterOne: FoodDay = {
      ...LOGGED_DAY,
      meals: { ...LOGGED_DAY.meals, lunch: [RICE, SABZI] },
    };
    const afterAll: FoodDay = {
      ...LOGGED_DAY,
      totals: { kcal: 150, proteinG: 10, carbsG: 20, fatG: 5, fiberG: 1 },
      meals: { ...LOGGED_DAY.meals, lunch: [] },
    };
    const deleteEntry = jest
      .spyOn(diaryStore, 'deleteEntry')
      .mockImplementation(async (id: string) => {
        const day = id === 'e2' ? afterOne : id === 'e3' ? afterOne : afterAll;
        diaryStore.apply(day);
        return day;
      });
    const alert = jest.spyOn(Alert, 'alert');
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('workout-start');

    // One food: its own edit screen. Several: the diary, to pick one.
    await user.press(screen.getByTestId('home-meal-breakfast-edit'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/food/entry',
      params: { id: 'e1', date: FOOD_DAY.date },
    });
    await user.press(screen.getByTestId('home-meal-lunch-edit'));
    expect(mockRouter.navigate).toHaveBeenCalledWith('/nutrition');

    await user.press(screen.getByTestId('meals-view-all-action'));
    expect(mockRouter.navigate).toHaveBeenCalledTimes(2);

    await user.press(screen.getByTestId('home-meal-lunch-delete'));
    expect(screen.getByTestId('home-delete-meal-dialog-title')).toHaveTextContent('Delete Lunch?');
    expect(screen.getByTestId('home-delete-meal-dialog-message')).toHaveTextContent(
      'All 3 foods in lunch will be removed from today.',
    );
    expect(deleteEntry).not.toHaveBeenCalled();
    await user.press(screen.getByTestId('home-delete-meal-dialog-confirm'));
    expect(alert).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('home-meal-lunch')).toBeNull());
    expect(deleteEntry.mock.calls.map((c) => c[0])).toEqual(['e2', 'e3', 'e4']);
    expect(screen.getByTestId('kcal-eaten')).toHaveTextContent('150');
  });

  it('keeps the meals that are left when a delete fails', async () => {
    diaryStore.apply(LOGGED_DAY);
    jest
      .spyOn(diaryStore, 'deleteEntry')
      .mockRejectedValue(new ApiClientError('NETWORK_ERROR', 'offline'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('workout-start');
    await user.press(screen.getByTestId('home-meal-breakfast-delete'));
    await user.press(screen.getByTestId('home-delete-meal-dialog-confirm'));
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith("Couldn't delete", expect.any(String)),
    );
    expect(screen.getByTestId('home-meal-breakfast')).toBeOnTheScreen();
    expect(screen.getByTestId('home-meal-breakfast-delete')).toBeOnTheScreen();
  });

  it('keeps the meal when its delete is cancelled', async () => {
    diaryStore.apply(LOGGED_DAY);
    const deleteEntry = jest.spyOn(diaryStore, 'deleteEntry');
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('workout-start');
    await user.press(screen.getByTestId('home-meal-breakfast-delete'));
    expect(screen.getByTestId('home-delete-meal-dialog')).toBeOnTheScreen();
    await user.press(screen.getByTestId('home-delete-meal-dialog-cancel'));
    expect(screen.queryByTestId('home-delete-meal-dialog')).toBeNull();
    expect(deleteEntry).not.toHaveBeenCalled();
    expect(screen.getByTestId('home-meal-breakfast')).toBeOnTheScreen();
  });

  it('opens the profile answers from the goal chip', async () => {
    diaryStore.apply(FOOD_DAY);
    meStore.commit({
      ...ME,
      fitness: { ...ME.fitness, goal: 'lose_fat' } as MeResponse['fitness'],
    });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('workout-start');
    expect(screen.getByTestId('home-goal')).toHaveTextContent('Goal: Lose fat');
    await user.press(screen.getByTestId('home-goal'));
    expect(mockRouter.push).toHaveBeenCalledWith('/edit-profile');
  });

  it("starts today's plan day from Home and opens the workout", async () => {
    diaryStore.apply(FOOD_DAY);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('workout-start');
    await act(async () => undefined);
    await user.press(screen.getByTestId('workout-start'));
    expect(mockStart).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Pull day', planId: PLAN.id, planDayIndex: 1 }),
      'kg',
    );
    expect(mockRouter.push).toHaveBeenCalledWith('/training/session');
  });

  it('resumes a running workout, even when the training summary is offline', async () => {
    mockActive.current = { name: 'Legs', startedAt: '2026-12-19T03:00:00.000Z' };
    mockTraining.summary.mockRejectedValue(new ApiClientError('NETWORK_ERROR', 'offline'));
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    expect(await screen.findByTestId('workout-resume')).toBeOnTheScreen();
    expect(await screen.findByTestId('week-error')).toBeOnTheScreen();
    await user.press(screen.getByTestId('workout-resume'));
    expect(mockRouter.push).toHaveBeenCalledWith('/training/session');
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('shows an offline body section with a retry that recovers', async () => {
    diaryStore.apply(FOOD_DAY);
    mockProgress.body.mockRejectedValueOnce(new ApiClientError('TIMEOUT', 'slow'));
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    expect(await screen.findByTestId('body-error')).toBeOnTheScreen();
    await user.press(screen.getByTestId('body-error-retry'));
    expect(await screen.findByTestId('body-latest')).toBeOnTheScreen();
  });

  it('routes quick actions to the existing screens', async () => {
    diaryStore.apply(FOOD_DAY);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('workout-start');
    await user.press(screen.getByTestId('quick-food'));
    await user.press(screen.getByTestId('quick-weight'));
    await user.press(screen.getByTestId('quick-progress'));
    await user.press(screen.getByTestId('home-scan'));
    await user.press(screen.getByTestId('home-avatar'));
    expect(mockRouter.push).toHaveBeenCalledWith('/food/search');
    expect(mockRouter.push).toHaveBeenCalledWith('/progress/log');
    expect(mockRouter.navigate).toHaveBeenCalledWith('/progress');
    expect(mockRouter.push).toHaveBeenCalledWith('/scan/food');
    expect(mockRouter.navigate).toHaveBeenCalledWith('/profile');
  });

  it('shows the labelled preview, and calls no API, without an account', async () => {
    mockSession.current = { status: 'preview' };
    await renderScreen(<HomeScreen />);
    expect(screen.getByTestId('preview-badge')).toBeOnTheScreen();
    expect(mockTraining.summary).not.toHaveBeenCalled();
    expect(mockProgress.body).not.toHaveBeenCalled();
  });
});
