import {
  BODY_SCAN_DISCLAIMER,
  type BodyScan,
  type BodyScanList,
  type BodyScanRequest,
  type MeResponse,
} from '@fito/shared';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { meStore } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import type { BodyScanApi } from '@/lib/progress/body-scan-api';
import { progressCache } from '@/lib/progress/cache';
import { renderScreen } from '@/test/render';
import { checkPhoto, newRequestId } from '../photo';
import { BodyScanDetailScreen } from '../screens/BodyScanDetailScreen';
import { BodyScanHistoryScreen } from '../screens/BodyScanHistoryScreen';
import { BodyScanScreen } from '../screens/BodyScanScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));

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
    useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()],
  };
});

const USER_ID = 'a'.repeat(24);
jest.mock('@/lib/auth/useSession', () => ({
  useSession: () => ({ status: 'signedIn', user: { id: 'a'.repeat(24) } }),
}));

// The history and detail hooks use the module's API object.
const mockList = jest.fn<Promise<BodyScanList>, [unknown]>();
const mockGet = jest.fn<Promise<BodyScan>, [string]>();
jest.mock('@/lib/progress/body-scan-api', () => ({
  bodyScanApi: {
    list: (...a: [unknown]) => mockList(...a),
    get: (...a: [string]) => mockGet(...a),
  },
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
  consents: {
    healthData: CONSENT,
    aiFoodPhotos: null,
    aiBodyPhotos: CONSENT,
    storeBodyPhotos: null,
  },
  targets: null,
};
const NO_CONSENT: MeResponse = { ...ME, consents: { ...ME.consents, aiBodyPhotos: null } };
const WITH_STORAGE: MeResponse = { ...ME, consents: { ...ME.consents, storeBodyPhotos: CONSENT } };

const SCAN: BodyScan = {
  id: 'b'.repeat(24),
  status: 'draft',
  createdAt: '2026-12-21T08:00:00.000Z',
  localDate: '2026-12-21',
  poses: ['front', 'side', 'back'],
  analysable: true,
  qualityIssues: [{ pose: 'back', issue: 'too_dark' }],
  summary: 'Balanced upper body with visible shoulder development.',
  observations: [
    { area: 'shoulders', note: 'Rounded deltoids are visible.', confidenceLevel: 'medium' },
  ],
  posture: { assessable: false, notes: [] },
  trackingSuggestions: ['Retake in the same light each month.'],
  bodyFatEstimate: { lowPct: 15, highPct: 20, confidenceLevel: 'low' },
  overallConfidence: 'medium',
  limitations: ['The back photo is dim.'],
  disclaimer: BODY_SCAN_DISCLAIMER,
  photoIds: [],
  expiresAt: '2026-12-22T08:00:00.000Z',
};
const PREVIOUS: BodyScan = {
  ...SCAN,
  id: 'c'.repeat(24),
  status: 'saved',
  localDate: '2026-11-21',
  observations: [{ area: 'shoulders', note: 'Narrower shoulders.', confidenceLevel: 'low' }],
  bodyFatEstimate: { lowPct: 17, highPct: 22, confidenceLevel: 'low' },
  expiresAt: null,
};
const UNREADABLE: BodyScan = {
  ...SCAN,
  analysable: false,
  qualityIssues: [{ pose: null, issue: 'no_person' }],
  summary: null,
  observations: [],
  bodyFatEstimate: null,
  overallConfidence: null,
};

function fakeApi(overrides: Partial<jest.Mocked<BodyScanApi>> = {}): jest.Mocked<BodyScanApi> {
  return {
    scan: jest.fn(async (_body: BodyScanRequest) => SCAN),
    list: jest.fn(async (_cursor?: string | null) => ({ scans: [], nextCursor: null })),
    get: jest.fn(async (_id: string) => SCAN),
    save: jest.fn(async (_id: string, photoIds: string[]) => ({
      ...SCAN,
      status: 'saved' as const,
      photoIds,
      expiresAt: null,
    })),
    remove: jest.fn(async (_id: string) => undefined),
    setConsent: jest.fn(async (_granted: boolean) => ME),
    ...overrides,
  };
}

const prepare = jest.fn(async () => ({ mimeType: 'image/jpeg' as const, data: 'A'.repeat(200) }));
const prepareForTimeline = jest.fn(async () => ({
  image: { mimeType: 'image/jpeg' as const, data: 'A'.repeat(200) },
  thumbnail: { mimeType: 'image/jpeg' as const, data: 'B'.repeat(100) },
}));

async function renderFlow(api = fakeApi(), extra: Record<string, unknown> = {}) {
  const props = {
    onClose: jest.fn(),
    onOpenHistory: jest.fn(),
    api,
    prepare,
    prepareForTimeline,
    ...extra,
  };
  await renderScreen(<BodyScanScreen {...props} />);
  return { props, api };
}

/** Guide → three photos (timer off) → review. */
async function captureAll(user: ReturnType<typeof userEvent.setup>) {
  await user.press(await screen.findByTestId('body-scan-start'));
  for (let i = 0; i < 3; i += 1) {
    if (i === 0) await user.press(await screen.findByTestId('body-camera-timer')); // 10s → off
    await user.press(await screen.findByTestId('body-camera-shutter'));
    if (i < 2) await screen.findByTestId('body-camera');
  }
  await screen.findByTestId('body-scan-review');
}

beforeEach(() => {
  jest.clearAllMocks();
  progressCache.invalidate('');
  meStore.commit(ME);
});

describe('BodyScanScreen', () => {
  it('asks for consent first, and stores it on the account', async () => {
    meStore.commit(NO_CONSENT);
    const api = fakeApi();
    await renderFlow(api);
    expect(await screen.findByTestId('body-scan-consent')).toHaveTextContent(/Google Gemini/);
    await userEvent.setup().press(screen.getByTestId('body-scan-consent-allow'));
    expect(api.setConsent).toHaveBeenCalledWith(true);
    expect(await screen.findByTestId('body-scan-guide')).toBeTruthy();
  });

  it('shows the error if saving consent fails, and closes on Not now', async () => {
    meStore.commit(NO_CONSENT);
    const api = fakeApi({
      setConsent: jest.fn(async (_granted: boolean): Promise<MeResponse> => {
        throw new ApiClientError('NETWORK_ERROR', 'offline');
      }),
    });
    const { props } = await renderFlow(api);
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('body-scan-consent-allow'));
    expect(await screen.findByTestId('body-scan-consent-error')).toBeTruthy();
    await user.press(screen.getByTestId('body-scan-consent-decline'));
    expect(props.onClose).toHaveBeenCalled();
    expect(api.scan).not.toHaveBeenCalled();
  });

  it('guides three photos, analyses them and saves only the result', async () => {
    const api = fakeApi({ list: jest.fn(async () => ({ scans: [PREVIOUS], nextCursor: null })) });
    const { props } = await renderFlow(api);
    const user = userEvent.setup();
    await captureAll(user);
    expect(mockTakePicture).toHaveBeenCalledTimes(3);

    await user.press(screen.getByTestId('body-scan-analyse'));
    expect(await screen.findByTestId('body-scan-result')).toBeTruthy();
    const sent = api.scan.mock.calls[0]?.[0] as BodyScanRequest;
    expect(sent.photos.map((p) => p.pose)).toEqual(['front', 'side', 'back']);
    expect(sent.requestId).toMatch(/^[0-9a-f-]{36}$/);

    expect(screen.getByTestId('body-scan-summary')).toHaveTextContent(/shoulder development/);
    expect(screen.getByTestId('body-fat-estimate')).toHaveTextContent(/15–20%/);
    expect(screen.getByTestId('body-fat-estimate')).toHaveTextContent(/not a measurement/);
    expect(screen.getByTestId('body-posture-unavailable')).toBeTruthy();
    expect(screen.getByTestId('body-scan-disclaimer')).toHaveTextContent(/not medical advice/i);
    expect(await screen.findByTestId('body-scan-compare')).toHaveTextContent(/30 days earlier/);
    // No photo-storage consent: nothing but the text result can be kept.
    expect(screen.getByTestId('body-scan-photos-not-kept')).toBeTruthy();

    await user.press(screen.getByTestId('body-scan-save'));
    expect(await screen.findByTestId('body-scan-saved')).toHaveTextContent(/Only the written/);
    expect(api.save).toHaveBeenCalledWith(SCAN.id, []);
    await user.press(screen.getByTestId('body-scan-open-history'));
    expect(props.onOpenHistory).toHaveBeenCalled();
  });

  it('keeps the photos only when photo storage is on and the user asks', async () => {
    meStore.commit(WITH_STORAGE);
    const api = fakeApi();
    let n = 0;
    const uploadPhoto = jest.fn(async () => ({ id: String(++n).padStart(24, '0') }));
    await renderFlow(api, { uploadPhoto });
    const user = userEvent.setup();
    await captureAll(user);
    await user.press(screen.getByTestId('body-scan-analyse'));
    await user.press(await screen.findByTestId('body-scan-keep-photos'));
    await user.press(screen.getByTestId('body-scan-save'));
    expect(await screen.findByTestId('body-scan-saved')).toHaveTextContent(/3 photos/);
    expect(uploadPhoto).toHaveBeenCalledTimes(3);
    expect(api.save).toHaveBeenCalledWith(SCAN.id, [
      '000000000000000000000001',
      '000000000000000000000002',
      '000000000000000000000003',
    ]);
  });

  it('shows a failure and retries with the same request id', async () => {
    const api = fakeApi();
    api.scan
      .mockRejectedValueOnce(new ApiClientError('AI_UNAVAILABLE', 'The body scan took too long.'))
      .mockResolvedValueOnce(SCAN);
    await renderFlow(api);
    const user = userEvent.setup();
    await captureAll(user);
    await user.press(screen.getByTestId('body-scan-analyse'));
    expect(await screen.findByTestId('body-scan-error-message')).toHaveTextContent(/too long/);
    await user.press(screen.getByTestId('body-scan-retry'));
    expect(await screen.findByTestId('body-scan-result')).toBeTruthy();
    const [first, second] = api.scan.mock.calls.map((c) => c[0].requestId);
    expect(second).toBe(first);
  });

  it('uses a new request id after a retake', async () => {
    const api = fakeApi();
    api.scan.mockRejectedValueOnce(new ApiClientError('AI_UNAVAILABLE', 'Busy'));
    await renderFlow(api);
    const user = userEvent.setup();
    await captureAll(user);
    await user.press(screen.getByTestId('body-scan-analyse'));
    await user.press(await screen.findByTestId('body-scan-error-review'));
    await user.press(await screen.findByTestId('body-review-side-retake'));
    await user.press(await screen.findByTestId('body-camera-shutter'));
    await user.press(await screen.findByTestId('body-scan-analyse'));
    await screen.findByTestId('body-scan-result');
    const [first, second] = api.scan.mock.calls.map((c) => c[0].requestId);
    expect(second).not.toBe(first);
  });

  it('returns to consent if the server says it was withdrawn', async () => {
    const api = fakeApi({
      scan: jest.fn(async (_body: BodyScanRequest): Promise<BodyScan> => {
        throw new ApiClientError('FORBIDDEN', 'Consent needed', 403, undefined, undefined, [
          { reason: 'AI_BODY_PHOTOS_CONSENT_REQUIRED' },
        ]);
      }),
    });
    await renderFlow(api);
    const user = userEvent.setup();
    await captureAll(user);
    await user.press(screen.getByTestId('body-scan-analyse'));
    expect(await screen.findByTestId('body-scan-consent')).toBeTruthy();
  });

  it('offers retake tips, not a save, when the photos could not be analysed', async () => {
    await renderFlow(fakeApi({ scan: jest.fn(async (_body: BodyScanRequest) => UNREADABLE) }));
    const user = userEvent.setup();
    await captureAll(user);
    await user.press(screen.getByTestId('body-scan-analyse'));
    expect(await screen.findByTestId('body-scan-result')).toHaveTextContent(/No person found/i);
    expect(screen.queryByTestId('body-scan-save')).toBeNull();
    expect(screen.queryByTestId('body-fat-estimate')).toBeNull();
    expect(screen.getByTestId('body-scan-retake')).toBeTruthy();
  });

  it('blocks analysis of a photo that is too small', async () => {
    const pickImage = jest.fn(async () => ({ uri: 'file:///tiny.jpg', width: 300, height: 400 }));
    const api = fakeApi();
    await renderFlow(api, { pickImage });
    const user = userEvent.setup();
    await user.press(await screen.getByTestId('body-pose-side'));
    await user.press(screen.getByTestId('body-pose-back'));
    await user.press(screen.getByTestId('body-scan-start'));
    await user.press(await screen.findByTestId('body-camera-gallery'));
    expect(await screen.findByTestId('body-review-front-low_resolution')).toBeTruthy();
    expect(screen.getByTestId('body-scan-analyse')).toBeDisabled();
    expect(api.scan).not.toHaveBeenCalled();
  });
});

describe('BodyScanHistoryScreen', () => {
  const render = () =>
    renderScreen(
      <BodyScanHistoryScreen onBack={jest.fn()} onOpenScan={jest.fn()} onNewScan={jest.fn()} />,
    );

  it('shows loading, then the empty state', async () => {
    let release = () => undefined as void;
    mockList.mockReturnValue(
      new Promise((resolve) => (release = () => resolve({ scans: [], nextCursor: null }))),
    );
    await render();
    expect(screen.getByTestId('body-history-loading')).toBeTruthy();
    await act(async () => release());
    expect(await screen.findByTestId('body-history-empty')).toBeTruthy();
  });

  it('lists saved scans', async () => {
    mockList.mockResolvedValue({ scans: [PREVIOUS], nextCursor: null });
    await render();
    expect(await screen.findByTestId(`body-scan-${PREVIOUS.id}`)).toHaveTextContent(/21 Nov 2026/);
  });

  it('shows a retryable error', async () => {
    mockList.mockRejectedValueOnce(new ApiClientError('NETWORK_ERROR', 'offline'));
    await render();
    expect(await screen.findByTestId('body-history-error')).toBeTruthy();
  });
});

describe('BodyScanDetailScreen', () => {
  it('shows the scan beside the one before it, and deletes it after confirming', async () => {
    const saved = { ...SCAN, status: 'saved' as const, expiresAt: null };
    mockGet.mockResolvedValue(saved);
    mockList.mockResolvedValue({ scans: [saved, PREVIOUS], nextCursor: null });
    const api = fakeApi();
    const onBack = jest.fn();
    await renderScreen(
      <BodyScanDetailScreen id={SCAN.id} onBack={onBack} api={api} confirm={(yes) => yes()} />,
    );
    expect(await screen.findByTestId('body-scan-report')).toBeTruthy();
    expect(await screen.findByTestId('body-compare-shoulders')).toHaveTextContent(
      /Narrower shoulders/,
    );
    await userEvent.setup().press(screen.getByTestId('body-scan-delete'));
    await waitFor(() => expect(onBack).toHaveBeenCalled());
    expect(api.remove).toHaveBeenCalledWith(SCAN.id);
  });

  it('shows an error if the scan is gone', async () => {
    mockGet.mockRejectedValue(new ApiClientError('NOT_FOUND', 'That body scan is gone.', 404));
    mockList.mockResolvedValue({ scans: [], nextCursor: null });
    await renderScreen(<BodyScanDetailScreen id={SCAN.id} onBack={jest.fn()} />);
    expect(await screen.findByTestId('body-scan-detail-error')).toBeTruthy();
  });
});

describe('photo helpers', () => {
  it('flags sideways and small photos, and leaves unknown sizes to the server', () => {
    expect(checkPhoto({ uri: 'x', width: 3000, height: 4000 })).toEqual([]);
    expect(checkPhoto({ uri: 'x', width: 4000, height: 3000 })).toEqual(['landscape']);
    expect(checkPhoto({ uri: 'x', width: 300, height: 400 })).toEqual(['low_resolution']);
    expect(checkPhoto({ uri: 'x', width: 0, height: 0 })).toEqual([]);
  });

  it('makes v4 uuids', () => {
    const a = newRequestId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newRequestId()).not.toBe(a);
  });
});
