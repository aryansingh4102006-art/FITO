import type {
  AchievementsResponse,
  BodyScan,
  BodyScanList,
  BodyProgress,
  MeResponse,
  NutritionTrend,
  ProgressPhotoList,
  StrengthProgress,
  TrainingProgress,
} from '@fito/shared';
import { act, screen, userEvent } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { meStore } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import { progressCache } from '@/lib/progress/cache';
import { renderScreen } from '@/test/render';
import { AchievementsScreen } from '../screens/AchievementsScreen';
import { LogBodyScreen } from '../screens/LogBodyScreen';
import { PhotosScreen } from '../screens/PhotosScreen';
import { ProgressScreen, type ProgressNavigation } from '../screens/ProgressScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('../photo-prep', () => ({
  preparePhoto: async () => ({
    image: { mimeType: 'image/jpeg', data: 'A'.repeat(100) },
    thumbnail: { mimeType: 'image/jpeg', data: 'B'.repeat(40) },
  }),
}));

const USER_ID = 'a'.repeat(24);
const mockSession = { current: { status: 'signedIn', user: { id: USER_ID } } as object };
jest.mock('@/lib/auth/useSession', () => ({ useSession: () => mockSession.current }));

const mockApi = {
  body: jest.fn<Promise<BodyProgress>, []>(),
  training: jest.fn<Promise<TrainingProgress>, []>(),
  strength: jest.fn<Promise<StrengthProgress>, []>(),
  nutrition: jest.fn<Promise<NutritionTrend>, [number]>(),
  achievements: jest.fn<Promise<AchievementsResponse>, []>(),
  photos: jest.fn<Promise<ProgressPhotoList>, [unknown]>(),
  photoImage: jest.fn(),
  logMeasurement: jest.fn(),
  uploadPhoto: jest.fn(),
  setPhotoConsent: jest.fn<Promise<MeResponse>, [boolean]>(),
};
jest.mock('@/lib/progress/api', () => ({
  progressApi: new Proxy(
    {},
    {
      get:
        (_t, key: string) =>
        (...args: unknown[]) =>
          (mockApi as unknown as Record<string, (...a: unknown[]) => unknown>)[key]?.(...args),
    },
  ),
}));

const mockBodyApi = { list: jest.fn<Promise<BodyScanList>, [unknown]>() };
jest.mock('@/lib/progress/body-scan-api', () => ({
  bodyScanApi: { list: (...args: [unknown]) => mockBodyApi.list(...args) },
}));

const CONSENT = { grantedAt: '2026-12-19T09:00:00.000Z', policyVersion: '2026-12' };
const ME: MeResponse = {
  user: {
    id: USER_ID,
    email: 'ada@example.com',
    emailVerified: true,
    onboardingCompleted: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  profile: {
    displayName: 'Ada',
    ageYears: 29,
    sex: 'female',
    heightCm: 168,
    weightKg: 64.5,
    timeZone: 'Asia/Kolkata',
  },
  fitness: null,
  diet: null,
  preferences: { units: 'metric' },
  consents: { healthData: CONSENT, aiFoodPhotos: null, storeBodyPhotos: null },
  targets: null,
};
const WITH_PHOTOS: MeResponse = { ...ME, consents: { ...ME.consents, storeBodyPhotos: CONSENT } };

const EMPTY_SERIES = { chest: [], waist: [], hips: [], arms: [], thighs: [], calves: [] };
const BODY: BodyProgress = {
  localDate: '2026-12-20',
  weight: [
    { localDate: '2026-12-01', value: 66 },
    { localDate: '2026-12-10', value: 65.2 },
    { localDate: '2026-12-20', value: 64.5 },
  ],
  bodyFatPct: [],
  measurements: { ...EMPTY_SERIES, waist: [{ localDate: '2026-12-20', value: 72 }] },
  goal: {
    targetKg: 60,
    startKg: 66,
    startDate: '2026-12-01',
    currentKg: 64.5,
    direction: 'lose',
    progressPct: 25,
    remainingKg: 4.5,
    reachedOn: null,
    milestones: [
      { pct: 25, weightKg: 64.5, reachedOn: '2026-12-20' },
      { pct: 50, weightKg: 63, reachedOn: null },
      { pct: 75, weightKg: 61.5, reachedOn: null },
      { pct: 100, weightKg: 60, reachedOn: null },
    ],
  },
};
const EMPTY_BODY: BodyProgress = {
  localDate: '2026-12-20',
  weight: [],
  bodyFatPct: [],
  measurements: EMPTY_SERIES,
  goal: null,
};

const bucket = (start: string, sessions = 0) => ({
  start,
  sessions,
  activeDays: sessions,
  volumeKg: sessions * 4000,
  sets: sessions * 15,
  durationSec: sessions * 3600,
});
const TRAINING: TrainingProgress = {
  localDate: '2026-12-20',
  weeklyTarget: 3,
  weeks: Array.from({ length: 26 }, (_, i) =>
    bucket(new Date(Date.UTC(2026, 5, 22 + i * 7)).toISOString().slice(0, 10), i % 3),
  ),
  months: Array.from({ length: 12 }, (_, i) =>
    bucket(`${i < 0 ? 2025 : 2026}-${String(i + 1).padStart(2, '0')}-01`, i),
  ),
  consistency: { weeks: 12, weeksTrained: 8, weeksOnTarget: 4, pct: 67 },
  streakWeeks: 2,
  bestStreakWeeks: 5,
  muscleSets: [{ muscle: 'chest', label: 'Chest', sets: 24 }],
  totals: { sessions: 30, volumeKg: 120000, durationSec: 108000 },
};
const STRENGTH: StrengthProgress = {
  exercises: [
    {
      exerciseId: 'bench-press',
      name: 'Bench press',
      muscle: 'chest',
      tracking: 'load',
      sessions: 6,
      lastLocalDate: '2026-12-18',
      bestE1rmKg: 70,
      bestWeightKg: 60,
      bestReps: 5,
      trend: [
        { localDate: '2026-11-01', value: 63 },
        { localDate: '2026-12-18', value: 70 },
      ],
      changePct: 11.1,
    },
  ],
};
const day = (localDate: string, kcal: number) => ({
  localDate,
  kcal,
  proteinG: 100,
  carbsG: 180,
  fatG: 60,
  entries: kcal > 0 ? 3 : 0,
  target: { kcal: 2000, proteinG: 110, carbsG: 200, fatG: 65 },
});
const NUTRITION: NutritionTrend = {
  localDate: '2026-12-20',
  days: Array.from({ length: 30 }, (_, i) =>
    day(new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10), i % 2 ? 1900 : 0),
  ),
  averages: { kcal: 1900, proteinG: 100, carbsG: 180, fatG: 60 },
  adherence: { loggedDays: 15, kcalOnTargetDays: 15, proteinHitDays: 15, daysWithTarget: 15 },
};
const ACHIEVEMENTS: AchievementsResponse = {
  achievements: [
    {
      id: 'first-workout',
      category: 'training',
      title: 'First workout',
      description: 'Log your first workout.',
      achieved: true,
      achievedOn: '2026-12-02',
      progress: { current: 1, target: 1 },
    },
    {
      id: 'ten-workouts',
      category: 'training',
      title: 'Ten workouts',
      description: 'Log 10 workouts.',
      achieved: false,
      achievedOn: null,
      progress: { current: 6, target: 10 },
    },
  ],
  records: [
    {
      exerciseId: 'bench-press',
      name: 'Bench press',
      e1rmKg: { value: 70, localDate: '2026-12-18' },
      weightKg: { value: 60, localDate: '2026-12-18', reps: 5 },
      reps: null,
      volumeKg: null,
    },
  ],
  recentPrs: [],
};
const NO_PHOTOS: ProgressPhotoList = { photos: [], nextCursor: null, total: 0 };

function nav(): jest.Mocked<ProgressNavigation> {
  return {
    onLogBody: jest.fn(),
    onOpenMeasurements: jest.fn(),
    onOpenGoal: jest.fn(),
    onOpenAchievements: jest.fn(),
    onOpenStrength: jest.fn(),
    onOpenExercise: jest.fn(),
    onOpenPhotos: jest.fn(),
    onOpenPhoto: jest.fn(),
    onOpenTrain: jest.fn(),
    onOpenNutrition: jest.fn(),
    onNewBodyScan: jest.fn(),
    onOpenBodyScans: jest.fn(),
    onOpenBodyScan: jest.fn(),
  };
}

const SAVED_SCAN: BodyScan = {
  id: 'c'.repeat(24),
  status: 'saved',
  createdAt: '2026-12-18T08:00:00.000Z',
  localDate: '2026-12-18',
  poses: ['front', 'side'],
  analysable: true,
  qualityIssues: [],
  summary: 'Balanced upper body with visible shoulder development.',
  observations: [],
  posture: { assessable: false, notes: [] },
  trackingSuggestions: [],
  bodyFatEstimate: { lowPct: 18, highPct: 23, confidenceLevel: 'low' },
  overallConfidence: 'medium',
  limitations: [],
  disclaimer: 'General observations only.',
  photoIds: [],
  expiresAt: null,
};

function serveEverything() {
  mockApi.body.mockResolvedValue(BODY);
  mockApi.training.mockResolvedValue(TRAINING);
  mockApi.strength.mockResolvedValue(STRENGTH);
  mockApi.nutrition.mockResolvedValue(NUTRITION);
  mockApi.achievements.mockResolvedValue(ACHIEVEMENTS);
  mockApi.photos.mockResolvedValue(NO_PHOTOS);
  mockBodyApi.list.mockResolvedValue({ scans: [], nextCursor: null });
}

beforeEach(() => {
  jest.clearAllMocks();
  progressCache.invalidate('');
  mockSession.current = { status: 'signedIn', user: { id: USER_ID } };
  mockBodyApi.list.mockResolvedValue({ scans: [], nextCursor: null });
  meStore.commit(ME);
});

describe('ProgressScreen', () => {
  it('explains itself when signed out and loads nothing', async () => {
    mockSession.current = { status: 'preview' };
    await renderScreen(<ProgressScreen {...nav()} />);
    expect(screen.getByTestId('progress-signed-out')).toBeTruthy();
    expect(mockApi.body).not.toHaveBeenCalled();
  });

  it('shows loading states while the analytics load', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const later = <T,>(value: T) => gate.then(() => value);
    mockApi.body.mockReturnValue(later(BODY));
    mockApi.training.mockReturnValue(later(TRAINING));
    mockApi.strength.mockReturnValue(later(STRENGTH));
    mockApi.nutrition.mockReturnValue(later(NUTRITION));
    mockApi.achievements.mockReturnValue(later(ACHIEVEMENTS));
    await renderScreen(<ProgressScreen {...nav()} />);
    expect(screen.getByTestId('body-loading')).toBeTruthy();
    expect(screen.getByTestId('training-loading')).toBeTruthy();
    expect(screen.getByTestId('nutrition-loading')).toBeTruthy();
    await act(async () => release());
    expect(await screen.findByTestId('goal-card')).toBeTruthy();
  });

  it('renders the dashboard from the API and navigates', async () => {
    serveEverything();
    const n = nav();
    await renderScreen(<ProgressScreen {...n} />);
    expect(await screen.findByTestId('goal-card')).toBeTruthy();
    expect(screen.getByTestId('weight-chart')).toBeTruthy();
    expect(screen.getByTestId('measure-waist')).toBeTruthy();
    expect(screen.getByTestId('nutrition-chart')).toBeTruthy();
    expect(screen.getByTestId('achievements-card')).toBeTruthy();
    expect(screen.getByText('Bench press')).toBeTruthy();
    expect(mockApi.nutrition).toHaveBeenCalledWith(30);
    // No photo consent: the intro, and the photo list is never requested.
    expect(screen.getByTestId('photos-intro')).toBeTruthy();
    expect(mockApi.photos).not.toHaveBeenCalled();

    const user = userEvent.setup();
    await user.press(screen.getByTestId('strength-bench-press'));
    expect(n.onOpenExercise).toHaveBeenCalledWith('bench-press');
    await user.press(screen.getByTestId('progress-log'));
    expect(n.onLogBody).toHaveBeenCalled();
  });

  it('offers a first body scan when there is no history', async () => {
    serveEverything();
    const n = nav();
    await renderScreen(<ProgressScreen {...n} />);
    expect(await screen.findByTestId('body-scans-empty')).toBeTruthy();
    await userEvent.setup().press(screen.getByTestId('body-scans-start'));
    expect(n.onNewBodyScan).toHaveBeenCalled();
  });

  it('shows the latest saved body scan, labelled as a visual estimate', async () => {
    serveEverything();
    mockBodyApi.list.mockResolvedValue({ scans: [SAVED_SCAN], nextCursor: null });
    const n = nav();
    await renderScreen(<ProgressScreen {...n} />);
    const card = await screen.findByTestId(`body-scan-${SAVED_SCAN.id}`);
    expect(card).toHaveTextContent(/18–23% body fat \(visual estimate\)/);
    const user = userEvent.setup();
    await user.press(card);
    expect(n.onOpenBodyScan).toHaveBeenCalledWith(SAVED_SCAN);
    await user.press(screen.getByTestId('body-scans-new'));
    expect(n.onNewBodyScan).toHaveBeenCalled();
  });

  it('shows a retryable error when body scans fail to load', async () => {
    serveEverything();
    mockBodyApi.list.mockRejectedValueOnce(new ApiClientError('NETWORK_ERROR', 'offline'));
    await renderScreen(<ProgressScreen {...nav()} />);
    expect(await screen.findByTestId('body-scans-error')).toBeTruthy();
  });

  it('shows honest empty states for a new account', async () => {
    serveEverything();
    mockApi.body.mockResolvedValue(EMPTY_BODY);
    mockApi.strength.mockResolvedValue({ exercises: [] });
    mockApi.nutrition.mockResolvedValue({
      ...NUTRITION,
      days: NUTRITION.days.map((d) => ({ ...d, kcal: 0, entries: 0 })),
      averages: null,
      adherence: { loggedDays: 0, kcalOnTargetDays: 0, proteinHitDays: 0, daysWithTarget: 0 },
    });
    await renderScreen(<ProgressScreen {...nav()} />);
    expect(await screen.findByTestId('weight-empty')).toBeTruthy();
    expect(screen.getByTestId('goal-card-empty')).toBeTruthy();
    expect(screen.getByTestId('measurements-empty')).toBeTruthy();
    expect(screen.getByTestId('strength-empty')).toBeTruthy();
    expect(screen.getByTestId('nutrition-empty')).toBeTruthy();
  });

  it('shows the offline state when the API is unreachable, and retries', async () => {
    serveEverything();
    mockApi.body.mockRejectedValueOnce(new ApiClientError('NETWORK_ERROR', 'offline'));
    await renderScreen(<ProgressScreen {...nav()} />);
    expect(await screen.findByTestId('body-error')).toBeTruthy();
    expect(screen.getByText(/Connect to the internet to see your progress/)).toBeTruthy();
    await userEvent.setup().press(screen.getByTestId('body-error-retry'));
    expect(await screen.findByTestId('goal-card')).toBeTruthy();
  });

  it('lists photos only once photo storage is allowed', async () => {
    serveEverything();
    meStore.commit(WITH_PHOTOS);
    await renderScreen(<ProgressScreen {...nav()} />);
    await screen.findByTestId('goal-card');
    expect(mockApi.photos).toHaveBeenCalled();
    expect(screen.queryByTestId('photos-intro')).toBeNull();
  });
});

describe('LogBodyScreen', () => {
  it('sends the entry in metric for the chosen day', async () => {
    mockApi.logMeasurement.mockResolvedValue({});
    const onClose = jest.fn();
    await renderScreen(<LogBodyScreen onClose={onClose} today="2026-12-20" />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId('field-weight'), '64.2');
    await user.type(screen.getByTestId('field-waist'), '71,5');
    await user.press(screen.getByTestId('log-prev-day'));
    await user.press(screen.getByTestId('log-save'));
    expect(mockApi.logMeasurement).toHaveBeenCalledWith({
      localDate: '2026-12-19',
      weightKg: 64.2,
      circumferencesCm: { waist: 71.5 },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('does not allow future days and shows validation without sending', async () => {
    await renderScreen(<LogBodyScreen onClose={jest.fn()} today="2026-12-20" />);
    const user = userEvent.setup();
    await user.press(screen.getByTestId('log-next-day'));
    expect(screen.getByTestId('log-date')).toHaveTextContent('Today');
    await user.type(screen.getByTestId('field-weight'), '5');
    await user.press(screen.getByTestId('log-save'));
    expect(mockApi.logMeasurement).not.toHaveBeenCalled();
    expect(screen.getByText(/between/)).toBeTruthy();
  });

  it('keeps the form and explains when offline', async () => {
    mockApi.logMeasurement.mockRejectedValue(new ApiClientError('TIMEOUT', 'slow'));
    const onClose = jest.fn();
    await renderScreen(<LogBodyScreen onClose={onClose} today="2026-12-20" />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId('field-weight'), '64');
    await user.press(screen.getByTestId('log-save'));
    expect(await screen.findByTestId('log-error')).toHaveTextContent(/offline/);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('PhotosScreen', () => {
  const props = () => ({ onBack: jest.fn(), onOpenPhoto: jest.fn(), onCompare: jest.fn() });

  it('asks for consent first and never lists photos without it', async () => {
    mockApi.setPhotoConsent.mockResolvedValue(WITH_PHOTOS);
    mockApi.photos.mockResolvedValue(NO_PHOTOS);
    await renderScreen(<PhotosScreen {...props()} today="2026-12-20" />);
    expect(screen.getByTestId('photo-consent')).toBeTruthy();
    expect(mockApi.photos).not.toHaveBeenCalled();
    await userEvent.setup().press(screen.getByTestId('photo-consent-allow'));
    expect(mockApi.setPhotoConsent).toHaveBeenCalledWith(true);
    expect(await screen.findByTestId('photos-none')).toBeTruthy();
  });

  it('offers the full consent text before allowing, without allowing', async () => {
    const { router } = jest.requireMock<{ router: { push: jest.Mock } }>('expo-router');
    await renderScreen(<PhotosScreen {...props()} today="2026-12-20" />);
    await userEvent.setup().press(screen.getByRole('link', { name: 'Read the full consent' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/legal/[id]',
      params: { id: 'progress-photo-consent' },
    });
    expect(mockApi.setPhotoConsent).not.toHaveBeenCalled();
    expect(screen.getByTestId('photo-consent')).toBeTruthy();
  });

  it('uploads a prepared photo with the chosen pose and day', async () => {
    meStore.commit(WITH_PHOTOS);
    mockApi.photos.mockResolvedValue(NO_PHOTOS);
    mockApi.uploadPhoto.mockResolvedValue({});
    const pickImage = jest.fn(async () => ({ uri: 'file:///x.jpg', width: 3000, height: 4000 }));
    await renderScreen(<PhotosScreen {...props()} pickImage={pickImage} today="2026-12-20" />);
    await screen.findByTestId('photos-none');
    const user = userEvent.setup();
    await user.press(screen.getByTestId('new-pose-side'));
    await user.press(screen.getByTestId('photo-gallery'));
    expect(pickImage).toHaveBeenCalledWith('library');
    expect(mockApi.uploadPhoto).toHaveBeenCalledWith({
      pose: 'side',
      localDate: '2026-12-20',
      image: { mimeType: 'image/jpeg', data: 'A'.repeat(100) },
      thumbnail: { mimeType: 'image/jpeg', data: 'B'.repeat(40) },
    });
    expect(await screen.findByTestId('photo-message')).toHaveTextContent(/Side photo saved/);
  });

  it('explains a refused camera permission', async () => {
    meStore.commit(WITH_PHOTOS);
    mockApi.photos.mockResolvedValue(NO_PHOTOS);
    const pickImage = jest.fn(async () => {
      throw new Error('camera-permission');
    });
    await renderScreen(<PhotosScreen {...props()} pickImage={pickImage} today="2026-12-20" />);
    await userEvent.setup().press(screen.getByTestId('photo-camera'));
    expect(await screen.findByTestId('photo-message')).toHaveTextContent(/camera access/);
    expect(mockApi.uploadPhoto).not.toHaveBeenCalled();
  });

  it('withdraws consent (deleting every photo) only after confirmation', async () => {
    meStore.commit(WITH_PHOTOS);
    mockApi.photos.mockResolvedValue(NO_PHOTOS);
    mockApi.setPhotoConsent.mockResolvedValue(ME);
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await renderScreen(<PhotosScreen {...props()} today="2026-12-20" />);
    await screen.findByTestId('photos-none');
    await userEvent.setup().press(screen.getByTestId('photos-turn-off'));
    expect(alert).toHaveBeenCalled();
    expect(mockApi.setPhotoConsent).toHaveBeenCalledWith(false);
    await act(async () => undefined);
    expect(await screen.findByTestId('photo-consent')).toBeTruthy();
    alert.mockRestore();
  });
});

describe('AchievementsScreen', () => {
  it('shows unlocked and in-progress achievements and personal records', async () => {
    mockApi.achievements.mockResolvedValue(ACHIEVEMENTS);
    const onOpenExercise = jest.fn();
    await renderScreen(<AchievementsScreen onBack={jest.fn()} onOpenExercise={onOpenExercise} />);
    expect(await screen.findByTestId('achievement-first-workout')).toBeTruthy();
    expect(screen.getByTestId('achievement-ten-workouts')).toBeTruthy();
    expect(screen.getAllByText('Bench press').length).toBeGreaterThan(0);
  });
});
