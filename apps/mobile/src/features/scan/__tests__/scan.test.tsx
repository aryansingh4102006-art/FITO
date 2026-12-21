import { scaleNutrients, type FoodDay, type MeResponse } from '@fito/shared';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { meStore } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import type { NutritionApi } from '@/lib/nutrition/api';
import { diaryStore } from '@/lib/nutrition/diary';
import { renderScreen } from '@/test/render';
import { SCAN } from '@/test/scan-fixtures';
import { FoodScanScreen } from '../screens/FoodScanScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const mockPermission = {
  current: { granted: true, canAskAgain: true } as {
    granted: boolean;
    canAskAgain: boolean;
  } | null,
};
const mockRequestPermission = jest.fn();
const mockTakePicture = jest.fn(async () => ({
  uri: 'file:///camera.jpg',
  width: 3000,
  height: 4000,
}));

jest.mock('expo-camera', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  function CameraView({
    ref,
    onCameraReady,
  }: {
    ref?: React.Ref<unknown>;
    onCameraReady?: () => void;
  }) {
    React.useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
    React.useEffect(() => onCameraReady?.(), [onCameraReady]);
    return <View testID="camera-preview" />;
  }
  return {
    CameraView,
    useCameraPermissions: () => [mockPermission.current, mockRequestPermission],
  };
});

const mockLaunchLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchLibrary(...args),
}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));

const ME: MeResponse = {
  user: {
    id: 'a'.repeat(24),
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
  consents: {
    healthData: { grantedAt: '2026-12-19T09:00:00.000Z', policyVersion: '2026-12' },
    aiFoodPhotos: { grantedAt: '2026-12-19T09:00:00.000Z', policyVersion: '2026-12' },
  },
  targets: null,
};
const WITHOUT_CONSENT: MeResponse = { ...ME, consents: { ...ME.consents, aiFoodPhotos: null } };

// 13:00 in Kolkata.
const NOW = new Date('2026-12-20T07:30:00.000Z');

function dayWith(kcal: number): FoodDay {
  return {
    date: '2026-12-20',
    totals: { kcal, proteinG: 10, carbsG: 20, fatG: 5, fiberG: 3 },
    meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
  };
}

function fakeApi(overrides: Partial<NutritionApi> = {}) {
  return {
    scanFood: jest.fn(async () => SCAN),
    confirmScan: jest.fn(async () => dayWith(900)),
    getDay: jest.fn(async () => dayWith(0)),
    deleteEntry: jest.fn(async () => dayWith(0)),
    setAiFoodConsent: jest.fn(async () => ME),
    ...overrides,
  } satisfies NutritionApi;
}

const prepare = jest.fn(async () => ({
  uri: 'file:///prepared.jpg',
  image: { mimeType: 'image/jpeg' as const, data: 'A'.repeat(200) },
}));

async function open(api = fakeApi(), me: MeResponse = ME) {
  meStore.commit(me);
  const onClose = jest.fn();
  const onOpenDiary = jest.fn();
  await renderScreen(
    <FoodScanScreen
      api={api}
      prepare={prepare}
      now={() => NOW}
      onClose={onClose}
      onOpenDiary={onOpenDiary}
    />,
  );
  return { api, onClose, onOpenDiary, user: userEvent.setup() };
}

async function captureAndAnalyse(user: ReturnType<typeof userEvent.setup>) {
  await user.press(await screen.findByTestId('scan-shutter'));
  await user.press(await screen.findByTestId('scan-analyse'));
}

beforeEach(() => {
  mockPermission.current = { granted: true, canAskAgain: true };
  mockTakePicture.mockClear();
  mockLaunchLibrary.mockReset();
  prepare.mockClear();
});

describe('AI food scanner', () => {
  it('asks for the AI photo consent first, then opens the camera', async () => {
    const { api, user } = await open(fakeApi(), WITHOUT_CONSENT);
    expect(screen.getByTestId('scan-consent')).toBeOnTheScreen();
    expect(screen.getByText('Not kept')).toBeOnTheScreen();
    await user.press(screen.getByTestId('scan-consent-allow'));
    expect(api.setAiFoodConsent).toHaveBeenCalledWith(true);
    expect(await screen.findByTestId('scan-camera')).toBeOnTheScreen();
  });

  it('captures, previews, analyses and shows an editable result', async () => {
    const { api, user } = await open();
    await user.press(await screen.findByTestId('scan-shutter'));
    expect(mockTakePicture).toHaveBeenCalled();
    expect(screen.getByTestId('scan-preview')).toBeOnTheScreen();

    await user.press(screen.getByTestId('scan-analyse'));
    expect(prepare).toHaveBeenCalledWith({ uri: 'file:///camera.jpg', width: 3000, height: 4000 });
    expect(api.scanFood).toHaveBeenCalledWith({ mimeType: 'image/jpeg', data: 'A'.repeat(200) });

    expect(await screen.findByTestId('scan-result')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Dal tadka')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Jeera rice')).toBeOnTheScreen();
    expect(screen.getByTestId('scan-item-0-confidence')).toHaveTextContent('High confidence');
    expect(screen.getByTestId('scan-item-1-confidence')).toHaveTextContent('Medium confidence');
    expect(screen.getByText('Ghee quantity is hard to see')).toBeOnTheScreen();
    const total = SCAN.items[0]!.nutrients.kcal + SCAN.items[1]!.nutrients.kcal;
    expect(screen.getByTestId('scan-total-kcal')).toHaveTextContent(String(total));
  });

  it('lets the user correct names and quantities, then saves exactly that', async () => {
    const { api, user, onOpenDiary } = await open();
    await captureAndAnalyse(user);
    await screen.findByTestId('scan-result');

    await user.clear(screen.getByTestId('scan-item-0-name'));
    await user.type(screen.getByTestId('scan-item-0-name'), 'Moong dal');
    await user.press(screen.getByTestId('scan-item-0-more')); // 150 → 160 g
    expect(screen.getByTestId('scan-item-0-kcal')).toHaveTextContent(
      String(scaleNutrients(SCAN.items[0]!.per100g, 160).kcal),
    );
    await user.press(screen.getByTestId('scan-item-1-remove'));
    expect(screen.getByTestId('scan-total-kcal')).toHaveTextContent(
      String(scaleNutrients(SCAN.items[0]!.per100g, 160).kcal),
    );
    await user.press(screen.getByText('Dinner'));

    await user.press(screen.getByTestId('scan-save'));
    expect(api.confirmScan).toHaveBeenCalledWith(SCAN.id, {
      meal: 'dinner',
      localDate: '2026-12-20',
      items: [{ itemId: '0', name: 'Moong dal', grams: 160 }],
    });
    expect(await screen.findByTestId('scan-saved')).toBeOnTheScreen();
    expect(screen.getByText('Added to Dinner')).toBeOnTheScreen();
    expect(screen.getByTestId('scan-saved-summary')).toHaveTextContent(/900 kcal today/);
    expect(diaryStore.getDay('2026-12-20')).toMatchObject({ status: 'ready' });

    await user.press(screen.getByTestId('scan-open-diary'));
    expect(onOpenDiary).toHaveBeenCalled();
  });

  it('does not save invalid edits', async () => {
    const { api, user } = await open();
    await captureAndAnalyse(user);
    await screen.findByTestId('scan-result');
    await user.clear(screen.getByTestId('scan-item-0-grams'));
    await user.press(screen.getByTestId('scan-save'));
    expect(screen.getByText('Enter 1 to 2000 g.')).toBeOnTheScreen();
    expect(api.confirmScan).not.toHaveBeenCalled();
  });

  it('shows an honest error when the AI is unavailable, and can retry', async () => {
    const api = fakeApi({
      scanFood: jest
        .fn()
        .mockRejectedValueOnce(
          new ApiClientError(
            'AI_UNAVAILABLE',
            'Food scanning is not set up on this server yet.',
            503,
          ),
        )
        .mockResolvedValueOnce(SCAN),
    });
    const { user } = await open(api);
    await captureAndAnalyse(user);
    expect(await screen.findByTestId('scan-error')).toBeOnTheScreen();
    expect(screen.getByTestId('scan-error-message')).toHaveTextContent(
      'Food scanning is not set up on this server yet.',
    );
    expect(screen.queryByTestId('scan-result')).toBeNull();

    await user.press(screen.getByTestId('scan-retry'));
    expect(await screen.findByTestId('scan-result')).toBeOnTheScreen();
  });

  it('says when no food was found instead of showing made-up items', async () => {
    const api = fakeApi({
      scanFood: jest.fn(async () => ({
        ...SCAN,
        foodDetected: false,
        items: [],
        totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 },
        overallConfidence: null,
        notes: 'This looks like a laptop.',
      })),
    });
    const { user } = await open(api);
    await captureAndAnalyse(user);
    expect(await screen.findByTestId('scan-no-food')).toBeOnTheScreen();
    expect(screen.getByText('This looks like a laptop.')).toBeOnTheScreen();
    await user.press(screen.getByTestId('scan-retake'));
    expect(await screen.findByTestId('scan-camera')).toBeOnTheScreen();
  });

  it('returns to the consent step if the server says consent is missing', async () => {
    const api = fakeApi({
      scanFood: jest.fn(async () => {
        throw new ApiClientError('FORBIDDEN', 'Allow FITO…', 403, 'r1', undefined, [
          { reason: 'AI_FOOD_PHOTOS_CONSENT_REQUIRED' },
        ]);
      }),
    });
    const { user } = await open(api);
    await captureAndAnalyse(user);
    expect(await screen.findByTestId('scan-consent')).toBeOnTheScreen();
  });

  it('offers the gallery when the camera is not allowed, and lets the photo be replaced', async () => {
    mockPermission.current = { granted: false, canAskAgain: true };
    mockLaunchLibrary
      .mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: 'file:///gallery.jpg', width: 800, height: 600 }],
      })
      .mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: 'file:///other.jpg', width: 900, height: 900 }],
      });
    const { api, user } = await open();
    expect(screen.getByTestId('scan-camera-permission')).toBeOnTheScreen();
    await user.press(screen.getByTestId('scan-allow-camera'));
    expect(mockRequestPermission).toHaveBeenCalled();

    await user.press(screen.getByTestId('scan-gallery-fallback'));
    expect(mockLaunchLibrary).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['images'] }),
    );
    expect(await screen.findByTestId('scan-preview')).toBeOnTheScreen();

    await user.press(screen.getByTestId('scan-preview-replace'));
    await user.press(await screen.findByTestId('scan-analyse'));
    await waitFor(() =>
      expect(prepare).toHaveBeenCalledWith({ uri: 'file:///other.jpg', width: 900, height: 900 }),
    );
    await act(async () => undefined);
    expect(api.scanFood).toHaveBeenCalled();
  });

  it('ignores a result that arrives after the user cancelled', async () => {
    let answer: (value: typeof SCAN) => void = () => undefined;
    const api = fakeApi({ scanFood: jest.fn(() => new Promise<typeof SCAN>((r) => (answer = r))) });
    const { user } = await open(api);
    await captureAndAnalyse(user);
    expect(await screen.findByTestId('scan-analysing')).toBeOnTheScreen();
    await user.press(screen.getByTestId('scan-cancel'));
    expect(await screen.findByTestId('scan-camera')).toBeOnTheScreen();
    await act(async () => answer(SCAN));
    expect(screen.queryByTestId('scan-result')).toBeNull();
  });
});
