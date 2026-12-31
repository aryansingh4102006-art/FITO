/**
 * Route guards (app/_layout.tsx) with the real root layout and stub screens: which part of the app
 * is reachable in each session state.
 */
import { act, screen } from '@testing-library/react-native';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { ApiClientError, type ApiRequest } from '@/lib/api/client';
import { session } from '@/lib/auth/session';
import AuthLayout from '../(auth)/_layout';
import RootLayout from '../_layout';

// The first renderRouter call in this file pays expo-router's one-off start-up cost. That is under
// 1 s on an idle machine, but crossed the 5 s default when all Jest workers started at once (npm run
// check). 15 s keeps headroom, as in the screen tests; a genuinely stuck test still fails.
jest.setTimeout(15_000);

const mockRequest = jest.fn<Promise<unknown>, [ApiRequest<unknown>]>();
const mockStorage = { token: null as string | null };

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

jest.mock('@/lib/auth/session', () => {
  const actual = jest.requireActual('@/lib/auth/session');
  return {
    ...actual,
    session: actual.createSessionManager({
      request: (req: ApiRequest<unknown>) => mockRequest(req),
      storage: {
        load: async () => mockStorage.token,
        save: async (token: string) => {
          mockStorage.token = token;
        },
        clear: async () => {
          mockStorage.token = null;
        },
      },
      device: () => undefined,
      now: () => Date.now(),
      allowPreview: true,
    }),
  };
});

const stub = (label: string) =>
  function Stub() {
    return <Text>{label}</Text>;
  };

function TabsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

// Same structure as src/app: the guards protect the (tabs) and (auth) groups by name.
const ROUTES = {
  _layout: RootLayout,
  '(tabs)/_layout': TabsLayout,
  '(auth)/_layout': { default: AuthLayout, unstable_settings: { anchor: 'welcome' } },
  '(tabs)/index': stub('Today'),
  '(auth)/welcome': stub('Welcome'),
  '(auth)/sign-in': stub('Sign in'),
  'verify-email': stub('Verify email'),
  onboarding: stub('Onboarding'),
  'session-unavailable': stub('Cannot reach FITO'),
  'legal/[id]': stub('Legal document'),
};

function sessionFor(emailVerified: boolean, onboardingCompleted = true) {
  const later = (ms: number) => new Date(Date.now() + ms).toISOString();
  return {
    user: {
      id: '6751f0a1b2c3d4e5f6a7b8c9',
      email: 'ada@example.com',
      emailVerified,
      onboardingCompleted,
      createdAt: later(0),
    },
    tokens: {
      tokenType: 'Bearer',
      accessToken: 'access',
      accessTokenExpiresAt: later(15 * 60_000),
      refreshToken: 'r'.repeat(43),
      refreshTokenExpiresAt: later(30 * 86_400_000),
    },
  };
}

async function launch() {
  await renderRouter(ROUTES, { initialUrl: '/' });
  // Let bootstrap settle and the guards re-render.
  await act(async () => {
    await jest.runOnlyPendingTimersAsync();
  });
}

beforeEach(() => {
  mockRequest.mockReset();
  mockStorage.token = null;
});

describe('route guards', () => {
  it('sends a signed-out user to the welcome screen, even for an app URL', async () => {
    await launch();
    expect(screen.getByText('Welcome')).toBeOnTheScreen();
    expect(screen.queryByText('Today')).toBeNull();
    expect(mockRequest).not.toHaveBeenCalled();
    expect(screen).toHavePathname('/welcome');
  });

  it('opens a legal document while signed out (linked from sign-up)', async () => {
    await launch();
    expect(screen.getByText('Welcome')).toBeOnTheScreen();
    await act(async () => {
      router.push('/legal/terms');
      await jest.runOnlyPendingTimersAsync();
    });
    expect(screen.getByText('Legal document')).toBeOnTheScreen();
    expect(screen).toHavePathname('/legal/terms');
  });

  it('opens a legal document during onboarding (linked from consent prompts)', async () => {
    mockStorage.token = 'stored';
    mockRequest.mockResolvedValue(sessionFor(true, false));
    await launch();
    expect(screen.getByText('Onboarding')).toBeOnTheScreen();
    await act(async () => {
      router.push('/legal/privacy-policy');
      await jest.runOnlyPendingTimersAsync();
    });
    expect(screen.getByText('Legal document')).toBeOnTheScreen();
  });

  it('resumes a stored session into the app', async () => {
    mockStorage.token = 'stored';
    mockRequest.mockResolvedValue(sessionFor(true));
    await launch();
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.queryByText('Welcome')).toBeNull();
  });

  it('opens the verification prompt once for an unverified account', async () => {
    mockStorage.token = 'stored';
    mockRequest.mockResolvedValue(sessionFor(false));
    await launch();
    expect(screen.getByText('Verify email')).toBeOnTheScreen();
  });

  it('shows the unavailable screen when a stored session cannot be resumed offline', async () => {
    mockStorage.token = 'stored';
    mockRequest.mockRejectedValue(
      new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.'),
    );
    await launch();
    expect(screen.getByText('Cannot reach FITO')).toBeOnTheScreen();
    expect(screen.queryByText('Welcome')).toBeNull();
    expect(screen.queryByText('Today')).toBeNull();
    expect(mockStorage.token).toBe('stored');
  });

  it('returns to the welcome screen on sign out', async () => {
    mockStorage.token = 'stored';
    mockRequest.mockImplementation(async (req) =>
      req.path === '/api/v1/auth/logout' ? undefined : sessionFor(true),
    );
    await launch();
    expect(screen.getByText('Today')).toBeOnTheScreen();
    await act(() => session.signOut());
    expect(screen.getByText('Welcome')).toBeOnTheScreen();
    expect(mockStorage.token).toBeNull();
  });

  it('sends a new account to onboarding, and into the app once it is complete', async () => {
    mockStorage.token = 'stored';
    const fresh = sessionFor(true, false);
    mockRequest.mockResolvedValue(fresh);
    await launch();
    expect(screen.getByText('Onboarding')).toBeOnTheScreen();
    expect(screen.queryByText('Today')).toBeNull();

    await act(async () => {
      session.setUser({ ...fresh.user, onboardingCompleted: true });
    });
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.queryByText('Onboarding')).toBeNull();
  });

  it('opens a signed-out start directly, with no launch screen', async () => {
    await launch();
    expect(screen.getByText('Welcome')).toBeOnTheScreen();
    expect(screen.queryByTestId('launch-screen')).toBeNull();
  });

  it('shows the launch screen only while a stored session is restored, then leaves at once', async () => {
    mockStorage.token = 'stored';
    let answer: (value: unknown) => void = () => undefined;
    mockRequest.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await renderRouter(ROUTES, { initialUrl: '/' });
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(screen.getByTestId('launch-screen')).toBeOnTheScreen();
    expect(screen.queryByText('Today')).toBeNull();
    expect(screen.queryByText('Welcome')).toBeNull();

    // The real screen mounts as soon as the session is restored; the launch screen fades over it.
    await act(async () => {
      answer(sessionFor(true));
    });
    expect(screen.getByText('Today')).toBeOnTheScreen();
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    expect(screen.queryByTestId('launch-screen')).toBeNull();
  });

  it('never leaves the launch screen up when the server cannot be reached', async () => {
    mockStorage.token = 'stored';
    let fail: (error: unknown) => void = () => undefined;
    mockRequest.mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    await renderRouter(ROUTES, { initialUrl: '/' });
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(screen.getByTestId('launch-screen')).toBeOnTheScreen();

    await act(async () => {
      fail(new ApiClientError('TIMEOUT', 'The FITO server took too long to answer.'));
    });
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    expect(screen.getByText('Cannot reach FITO')).toBeOnTheScreen();
    expect(screen.queryByTestId('launch-screen')).toBeNull();
  });

  it('waits until onboarding is done before asking an unverified account to verify', async () => {
    mockStorage.token = 'stored';
    const fresh = sessionFor(false, false);
    mockRequest.mockResolvedValue(fresh);
    await launch();
    expect(screen.getByText('Onboarding')).toBeOnTheScreen();
    expect(screen.queryByText('Verify email')).toBeNull();

    await act(async () => {
      session.setUser({ ...fresh.user, onboardingCompleted: true });
    });
    // The prompt is scheduled after the app screens mount.
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    expect(screen.getByText('Verify email')).toBeOnTheScreen();
  });
});
