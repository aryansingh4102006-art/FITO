import type {
  LogWorkoutRequest,
  SavePlanRequest,
  TrainingSummary,
  WorkoutHistory,
  WorkoutPlan,
  WorkoutSession,
} from '@fito/shared';
import { act, screen, userEvent, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { ApiClientError } from '@/lib/api/client';
import type { SessionState } from '@/lib/auth/session';
import { createActiveWorkoutStore } from '@/lib/training/active-workout';
import { trainingCache } from '@/lib/training/cache';
import { createMemoryStorage } from '@/lib/training/storage';
import { renderScreen } from '@/test/render';
import { ExerciseLibraryScreen } from '../screens/ExerciseLibraryScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { PlanEditorScreen } from '../screens/PlanEditorScreen';
import { TrainScreen } from '../screens/TrainScreen';
import { WorkoutDetailScreen } from '../screens/WorkoutDetailScreen';
import { WorkoutSessionScreen } from '../screens/WorkoutSessionScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('@/lib/auth/useSession', () => ({
  useSession: () => ({ status: 'signedIn', user: { id: 'a'.repeat(24) } }),
}));

const mockSummary = jest.fn<Promise<TrainingSummary>, []>();
const mockGetPlan = jest.fn<Promise<WorkoutPlan>, [string]>();
jest.mock('@/lib/training/api', () => ({
  trainingApi: {
    summary: () => mockSummary(),
    getPlan: (id: string) => mockGetPlan(id),
  },
}));

const WEEK = [
  '2026-12-14',
  '2026-12-15',
  '2026-12-16',
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
  '2026-12-20',
];

const SUMMARY: TrainingSummary = {
  localDate: '2026-12-20',
  week: WEEK.map((localDate) => ({
    localDate,
    trained: localDate === '2026-12-18',
    volumeKg: localDate === '2026-12-18' ? 5400 : 0,
  })),
  thisWeek: { sessions: 1, volumeKg: 5400, sets: 18, durationSec: 3600 },
  streakWeeks: 3,
  totals: { sessions: 12 },
  activePlan: {
    id: 'p'.repeat(24),
    name: 'Push Pull Legs',
    dayCount: 3,
    nextDay: {
      index: 1,
      name: 'Pull',
      exerciseCount: 6,
      estimatedMinutes: 60,
      muscles: ['Back', 'Biceps'],
    },
  },
  recentSessions: [
    {
      id: 's'.repeat(24),
      name: 'Push',
      localDate: '2026-12-18',
      startedAt: '2026-12-18T12:00:00.000Z',
      durationSec: 3600,
      totalVolumeKg: 5400,
      totalSets: 18,
      exerciseNames: ['Barbell Bench Press', 'Overhead Press'],
      exerciseCount: 5,
      prCount: 1,
    },
  ],
  recentPrs: [
    {
      exerciseId: 'barbell-bench-press',
      exerciseName: 'Barbell Bench Press',
      type: 'e1rm',
      value: 105,
      previous: 100,
      localDate: '2026-12-18',
      sessionId: 's'.repeat(24),
    },
  ],
};

const nav = () => ({
  onOpenSession: jest.fn(),
  onOpenPlans: jest.fn(),
  onOpenExercises: jest.fn(),
  onOpenExercise: jest.fn(),
  onOpenHistory: jest.fn(),
  onOpenWorkout: jest.fn(),
});

beforeEach(() => {
  trainingCache.invalidate('');
  mockSummary.mockReset();
  mockGetPlan.mockReset();
});
afterEach(() => jest.restoreAllMocks());

describe('Train screen', () => {
  it('shows the next plan day, this week, PRs and recent workouts', async () => {
    mockSummary.mockResolvedValue(SUMMARY);
    mockGetPlan.mockResolvedValue({
      id: 'p'.repeat(24),
      name: 'Push Pull Legs',
      split: 'ppl',
      isActive: true,
      days: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    const n = nav();
    const user = userEvent.setup();
    await renderScreen(<TrainScreen {...n} />);

    expect(await screen.findByTestId('next-workout')).toHaveTextContent(/Pull/);
    expect(screen.getByTestId('next-workout')).toHaveTextContent(
      /6 exercises · about 60 min · Back, Biceps/,
    );
    expect(screen.getByTestId('train-streak')).toHaveTextContent('3 week streak');
    expect(screen.getByTestId('stat-sessions')).toHaveTextContent(/1/);
    expect(screen.getByTestId('stat-volume')).toHaveTextContent(/5,400/);
    expect(screen.getByTestId('recent-prs')).toHaveTextContent(/Barbell Bench Press.*105 kg/);
    expect(screen.getByTestId(`workout-${'s'.repeat(24)}`)).toHaveTextContent(/1 PR/);

    await user.press(screen.getByTestId('train-plans'));
    await user.press(screen.getByTestId('train-exercises'));
    await user.press(screen.getByTestId('train-history'));
    await user.press(screen.getByTestId(`workout-${'s'.repeat(24)}`));
    expect(n.onOpenPlans).toHaveBeenCalled();
    expect(n.onOpenExercises).toHaveBeenCalled();
    expect(n.onOpenHistory).toHaveBeenCalled();
    expect(n.onOpenWorkout).toHaveBeenCalledWith('s'.repeat(24));
    expect(mockGetPlan).toHaveBeenCalledWith('p'.repeat(24));
  });

  it('suggests choosing a plan and shows the empty state for a new lifter', async () => {
    mockSummary.mockResolvedValue({
      ...SUMMARY,
      activePlan: null,
      recentSessions: [],
      recentPrs: [],
      streakWeeks: 0,
      totals: { sessions: 0 },
    });
    const n = nav();
    const user = userEvent.setup();
    await renderScreen(<TrainScreen {...n} />);
    expect(await screen.findByTestId('no-plan')).toBeOnTheScreen();
    expect(screen.getByTestId('train-empty')).toBeOnTheScreen();
    expect(screen.queryByTestId('train-streak')).toBeNull();
    await user.press(screen.getByTestId('choose-plan'));
    expect(n.onOpenPlans).toHaveBeenCalled();
  });

  it('shows loading, then a distinct offline state with retry', async () => {
    let fail: (e: unknown) => void = () => undefined;
    mockSummary.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
    const user = userEvent.setup();
    await renderScreen(<TrainScreen {...nav()} />);
    expect(screen.getByTestId('train-loading')).toBeOnTheScreen();
    await act(async () => fail(new ApiClientError('NETWORK_ERROR', 'No connection.')));
    expect(await screen.findByTestId('train-error')).toHaveTextContent(/You're offline/);
    mockSummary.mockResolvedValue(SUMMARY);
    await user.press(screen.getByTestId('train-error-retry'));
    expect(await screen.findByTestId('next-workout')).toBeOnTheScreen();
  });

  it('shows a server error message', async () => {
    mockSummary.mockRejectedValue(new ApiClientError('INTERNAL_ERROR', 'boom', 500));
    await renderScreen(<TrainScreen {...nav()} />);
    expect(await screen.findByTestId('train-error')).toHaveTextContent(/Couldn't load this/);
  });
});

// ---------------------------------------------------------------------------------------------

function fakeSessionDeps() {
  const state = { status: 'signedIn', user: { id: 'a'.repeat(24) } } as SessionState;
  return { getSession: () => state, subscribeSession: () => () => undefined };
}

const savedSession = (req: LogWorkoutRequest): WorkoutSession => ({
  id: 'w'.repeat(24),
  name: req.name,
  planId: null,
  planDayIndex: null,
  localDate: '2026-12-20',
  startedAt: req.startedAt,
  endedAt: req.endedAt,
  durationSec: 1800,
  notes: null,
  exercises: [],
  totalVolumeKg: 0,
  totalSets: 1,
  totalReps: 8,
  prs: [],
});

async function sessionSetup() {
  const logWorkout = jest.fn(async (req: LogWorkoutRequest) => savedSession(req));
  const store = createActiveWorkoutStore({
    storage: createMemoryStorage(),
    api: { logWorkout, lastPerformance: async () => ({ items: [] }) },
    ...fakeSessionDeps(),
  });
  await act(async () => undefined); // restore
  store.start(
    {
      name: 'Push',
      exercises: [
        { exerciseId: 'barbell-bench-press', sets: 2, repMin: 8, repMax: 10, restSec: 90 },
      ],
    },
    'kg',
  );
  const onClose = jest.fn();
  const onFinished = jest.fn();
  await renderScreen(
    <WorkoutSessionScreen store={store} onClose={onClose} onFinished={onFinished} />,
  );
  return { store, logWorkout, onClose, onFinished, user: userEvent.setup() };
}

const set = (i: number) => `session-exercise-barbell-bench-press-set-${i}`;

describe('Live workout', () => {
  it('logs sets with a rest timer and finishes with server-bound kg values', async () => {
    const { user, logWorkout, onFinished } = await sessionSetup();
    expect(screen.getByTestId('session-name')).toHaveDisplayValue('Push');

    await user.type(screen.getByTestId(`${set(0)}-weight`), '80');
    await user.type(screen.getByTestId(`${set(0)}-reps`), '8');
    await user.press(screen.getByTestId(`${set(0)}-done`));
    expect(screen.getByTestId('rest-timer')).toBeOnTheScreen();
    expect(screen.getByTestId('rest-remaining')).toHaveTextContent('1:30');
    await user.press(screen.getByTestId('rest-plus'));
    expect(screen.getByTestId('rest-remaining')).toHaveTextContent('1:45');
    await user.press(screen.getByTestId('rest-skip'));
    expect(screen.queryByTestId('rest-timer')).toBeNull();
    expect(screen.getByTestId('session-stats')).toHaveTextContent(/1 set · 640 kg/);

    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await user.press(screen.getByTestId('session-finish'));
    expect(alert).toHaveBeenCalledWith(
      'Finish workout?',
      expect.stringMatching(/1 set isn’t ticked off/),
      expect.anything(),
    );
    expect(logWorkout).toHaveBeenCalledWith(
      expect.objectContaining({
        exercises: [
          { exerciseId: 'barbell-bench-press', sets: [{ type: 'working', weightKg: 80, reps: 8 }] },
        ],
      }),
    );
    expect(onFinished).toHaveBeenCalledWith('w'.repeat(24));
  });

  it('explains what is missing instead of ticking an empty set', async () => {
    const { user } = await sessionSetup();
    await user.press(screen.getByTestId(`${set(0)}-done`));
    expect(screen.getByTestId('session-message')).toHaveTextContent('Enter the weight in kg.');
    await user.press(screen.getByTestId('session-finish'));
    expect(screen.getByTestId('session-message')).toHaveTextContent(
      'Tick off at least one set before finishing.',
    );
  });

  it('keeps the workout on the phone when finishing offline', async () => {
    const { user, store, logWorkout, onClose } = await sessionSetup();
    logWorkout.mockRejectedValueOnce(new ApiClientError('NETWORK_ERROR', 'No connection.'));
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await user.type(screen.getByTestId(`${set(0)}-weight`), '60');
    await user.type(screen.getByTestId(`${set(0)}-reps`), '5');
    await user.press(screen.getByTestId(`${set(0)}-done`));
    await user.press(screen.getByTestId(`${set(1)}-weight`));
    await user.type(screen.getByTestId(`${set(1)}-reps`), '5');
    await user.type(screen.getByTestId(`${set(1)}-weight`), '60');
    await user.press(screen.getByTestId(`${set(1)}-done`));
    await user.press(screen.getByTestId('session-finish'));
    expect(alert).toHaveBeenCalledWith(
      'Workout saved',
      "Saved on this phone. It uploads as soon as you're back online.",
    );
    expect(onClose).toHaveBeenCalled();
    expect(store.getState().pending).toHaveLength(1);
  });

  it('adds exercises from the picker, adds sets and discards', async () => {
    const { user, store, onClose } = await sessionSetup();
    await user.press(screen.getByTestId('session-add-exercises'));
    await user.type(screen.getByTestId('picker-browser-search'), 'lateral');
    await user.press(screen.getByTestId('exercise-lateral-raise'));
    await user.press(screen.getByTestId('picker-add'));
    expect(screen.getByTestId('session-exercise-lateral-raise')).toBeOnTheScreen();
    await user.press(screen.getByTestId('session-exercise-lateral-raise-add-set'));
    expect(store.getState().active?.exercises[1]?.sets).toHaveLength(4);

    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await user.press(screen.getByTestId('session-discard'));
    expect(store.getState().active).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------

describe('Exercise library', () => {
  it('searches and filters the bundled library', async () => {
    const user = userEvent.setup();
    await renderScreen(<ExerciseLibraryScreen onBack={jest.fn()} onOpenExercise={jest.fn()} />);
    await user.type(screen.getByTestId('exercise-browser-search'), 'squat');
    expect(screen.getByTestId('exercise-back-squat')).toBeOnTheScreen();
    expect(screen.queryByTestId('exercise-deadlift')).toBeNull();
    await user.press(screen.getByTestId('equipment-machine'));
    expect(screen.getByTestId('exercise-hack-squat')).toBeOnTheScreen();
    expect(screen.queryByTestId('exercise-back-squat')).toBeNull();
    await user.clear(screen.getByTestId('exercise-browser-search'));
    await user.type(screen.getByTestId('exercise-browser-search'), 'zzz');
    expect(screen.getByTestId('exercise-browser-empty')).toBeOnTheScreen();
  });
});

describe('Plan editor', () => {
  const api = () => ({
    getPlan: jest.fn(),
    createPlan: jest.fn(async (body: SavePlanRequest): Promise<WorkoutPlan> => ({
      id: 'n'.repeat(24),
      ...body,
      isActive: true,
      days: body.days.map((d, index) => ({ ...d, index })),
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    })),
    updatePlan: jest.fn(),
    deletePlan: jest.fn(),
    summary: jest.fn(async () => SUMMARY),
  });

  it('starts from a template, edits targets and saves', async () => {
    const a = api();
    const onSaved = jest.fn();
    const user = userEvent.setup();
    await renderScreen(
      <PlanEditorScreen
        planId={null}
        split="ppl"
        onBack={jest.fn()}
        onSaved={onSaved}
        onDeleted={jest.fn()}
        api={a}
      />,
    );
    expect(screen.getByTestId('plan-name')).toHaveDisplayValue('Push Pull Legs');
    expect(screen.getByTestId('plan-day-2-name')).toHaveDisplayValue('Legs');

    const row = 'plan-day-0-exercise-0';
    expect(screen.getByTestId(`${row}-summary`)).toHaveTextContent(/4 × 6–10 · rest 2:30/);
    await user.press(screen.getByTestId(`${row}-toggle`));
    await user.press(screen.getByTestId(`${row}-sets-plus`));
    await user.press(screen.getByTestId(`${row}-repmax-minus`));
    expect(screen.getByTestId(`${row}-summary`)).toHaveTextContent(/5 × 6–9/);

    await user.press(screen.getByTestId('plan-save'));
    expect(a.createPlan).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Push Pull Legs', split: 'ppl', activate: true }),
    );
    expect(a.createPlan.mock.calls[0]?.[0].days[0]?.exercises[0]).toEqual({
      exerciseId: 'barbell-bench-press',
      sets: 5,
      repMin: 6,
      repMax: 9,
      restSec: 150,
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it('validates before saving', async () => {
    const a = api();
    const user = userEvent.setup();
    await renderScreen(
      <PlanEditorScreen
        planId={null}
        split="custom"
        onBack={jest.fn()}
        onSaved={jest.fn()}
        onDeleted={jest.fn()}
        api={a}
      />,
    );
    await user.press(screen.getByTestId('plan-save'));
    expect(screen.getByTestId('plan-save-error')).toHaveTextContent(
      'Day 1: Add at least one exercise to each day.',
    );
    await user.clear(screen.getByTestId('plan-name'));
    await user.press(screen.getByTestId('plan-day-0-add'));
    await user.press(
      within(screen.getByTestId('exercise-picker')).getByTestId('exercise-deadlift'),
    );
    await user.press(screen.getByTestId('picker-add'));
    await user.press(screen.getByTestId('plan-save'));
    expect(screen.getByTestId('plan-save-error')).toHaveTextContent('Give the plan a name.');
    expect(a.createPlan).not.toHaveBeenCalled();
  });
});

describe('History and workout detail', () => {
  const item = (id: string, name: string) => ({ ...SUMMARY.recentSessions[0]!, id, name });

  it('lists workouts and loads older pages', async () => {
    const history = jest
      .fn<Promise<WorkoutHistory>, [string | null | undefined]>()
      .mockResolvedValueOnce({ sessions: [item('1'.repeat(24), 'Push')], nextCursor: 'cursor' })
      .mockResolvedValueOnce({ sessions: [item('2'.repeat(24), 'Legs')], nextCursor: null });
    const user = userEvent.setup();
    await renderScreen(
      <HistoryScreen onBack={jest.fn()} onOpenWorkout={jest.fn()} api={{ history }} />,
    );
    expect(await screen.findByTestId(`workout-${'1'.repeat(24)}`)).toBeOnTheScreen();
    await user.press(screen.getByTestId('history-more'));
    expect(history).toHaveBeenLastCalledWith('cursor');
    expect(await screen.findByTestId(`workout-${'2'.repeat(24)}`)).toBeOnTheScreen();
    expect(screen.queryByTestId('history-more')).toBeNull();
  });

  it('shows an empty history', async () => {
    await renderScreen(
      <HistoryScreen
        onBack={jest.fn()}
        onOpenWorkout={jest.fn()}
        api={{ history: async () => ({ sessions: [], nextCursor: null }) }}
      />,
    );
    expect(await screen.findByTestId('history-empty')).toBeOnTheScreen();
  });

  it('celebrates PRs and deletes a workout after confirmation', async () => {
    const session: WorkoutSession = {
      ...savedSession({
        clientId: 'x'.repeat(16),
        name: 'Push',
        startedAt: '2026-12-20T10:00:00.000Z',
        endedAt: '2026-12-20T11:00:00.000Z',
        exercises: [],
      }),
      totalVolumeKg: 1240,
      exercises: [
        {
          exerciseId: 'barbell-bench-press',
          name: 'Barbell Bench Press',
          sets: [
            { type: 'warmup', weightKg: 40, reps: 10 },
            { type: 'working', weightKg: 100, reps: 5 },
          ],
          volumeKg: 500,
          bestE1rmKg: 116.7,
        },
      ],
      prs: [
        {
          exerciseId: 'barbell-bench-press',
          exerciseName: 'Barbell Bench Press',
          type: 'weight',
          value: 100,
          previous: 95,
        },
      ],
    };
    const a = {
      getWorkout: jest.fn(async () => session),
      deleteWorkout: jest.fn(async () => undefined),
      summary: jest.fn(async () => SUMMARY),
    };
    const onDeleted = jest.fn();
    const user = userEvent.setup();
    await renderScreen(
      <WorkoutDetailScreen
        workoutId={session.id}
        celebrate
        onBack={jest.fn()}
        onOpenExercise={jest.fn()}
        onDeleted={onDeleted}
        api={a}
      />,
    );
    expect(await screen.findByTestId('workout-celebrate')).toHaveTextContent(
      /You set a new personal record/,
    );
    expect(screen.getByTestId('detail-prs')).toHaveTextContent(/Heaviest weight · was 95 kg/);
    expect(screen.getByTestId('detail-exercise-0')).toHaveTextContent(/100 kg × 5/);
    expect(screen.getByTestId('detail-volume')).toHaveTextContent(/1,240/);

    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await user.press(screen.getByTestId('workout-delete'));
    await act(async () => undefined);
    expect(a.deleteWorkout).toHaveBeenCalledWith(session.id);
    expect(onDeleted).toHaveBeenCalled();
  });
});
