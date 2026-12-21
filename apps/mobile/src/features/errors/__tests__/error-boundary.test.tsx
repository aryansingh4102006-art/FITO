/**
 * Route error boundaries: the fallback itself, the boundary inside the real router (a crashing
 * tab, a nested screen, the root layout), and a check that every route file exports it.
 */
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import TabsLayout from '@/app/(tabs)/_layout';
import { renderScreen } from '@/test/render';
import { ERROR_FALLBACK_COPY, ErrorFallback, RouteErrorBoundary } from '..';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

const mockSession = { current: { status: 'signedIn' } as { status: string } };
jest.mock('@/lib/auth/useSession', () => ({ useSession: () => mockSession.current }));

const SECRET_DETAIL = 'Kaboom: internal detail that users must not see';

let consoleError: jest.SpyInstance;
beforeEach(() => {
  mockSession.current = { status: 'signedIn' };
  // React reports every caught render error with console.error. Keep the output readable, but
  // assert on it in the tests below so the crashes are real, not assumed.
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  consoleError.mockRestore();
});

async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
}

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('ErrorFallback', () => {
  it('explains the problem in plain words and offers both ways out', async () => {
    await renderScreen(
      <ErrorFallback
        error={new Error(SECRET_DETAIL)}
        onRetry={jest.fn()}
        onHome={jest.fn()}
        showDetails={false}
      />,
    );
    expect(screen.getByText(ERROR_FALLBACK_COPY.title)).toBeOnTheScreen();
    expect(screen.getByText(ERROR_FALLBACK_COPY.message)).toBeOnTheScreen();
    expect(screen.getByTestId('route-error-retry')).toHaveAccessibleName(ERROR_FALLBACK_COPY.retry);
    expect(screen.getByTestId('route-error-home')).toHaveAccessibleName(ERROR_FALLBACK_COPY.home);
    // Announced to screen readers as soon as it appears.
    const card = screen.getByTestId('route-error-card');
    expect(card.props.accessibilityRole).toBe('alert');
    expect(card.props.accessibilityLiveRegion).toBe('assertive');
  });

  it('hides the error message in release builds', async () => {
    await renderScreen(
      <ErrorFallback
        error={new Error(SECRET_DETAIL)}
        onRetry={jest.fn()}
        onHome={jest.fn()}
        showDetails={false}
      />,
    );
    expect(screen.queryByTestId('route-error-details')).toBeNull();
    expect(screen.queryByText(SECRET_DETAIL)).toBeNull();
  });

  it('shows the error message to developers', async () => {
    await renderScreen(
      <ErrorFallback
        error={new Error(SECRET_DETAIL)}
        onRetry={jest.fn()}
        onHome={jest.fn()}
        showDetails
      />,
    );
    expect(screen.getByTestId('route-error-details')).toHaveTextContent(SECRET_DETAIL);
  });

  it('runs one action at a time and ignores repeated taps', async () => {
    const pending = deferred();
    const onRetry = jest.fn(() => pending.promise);
    const onHome = jest.fn();
    await renderScreen(
      <ErrorFallback
        error={new Error('x')}
        onRetry={onRetry}
        onHome={onHome}
        showDetails={false}
      />,
    );

    await press('route-error-retry');
    await press('route-error-retry');
    await press('route-error-home');
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onHome).not.toHaveBeenCalled();
    expect(screen.getByTestId('route-error-retry')).toBeDisabled();
    expect(screen.getByTestId('route-error-home')).toBeDisabled();

    await act(async () => {
      pending.resolve();
    });
    expect(screen.getByTestId('route-error-retry')).toBeEnabled();
    await press('route-error-home');
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});

describe('RouteErrorBoundary in the router', () => {
  const crash = { current: true };
  function Fragile({ label }: { label: string }) {
    if (crash.current) throw new Error(SECRET_DETAIL);
    return <Text>{label}</Text>;
  }
  const fragile = (label: string) => ({
    default: () => <Fragile label={label} />,
    ErrorBoundary: RouteErrorBoundary,
  });
  const stub = (label: string) => ({
    default: () => <Text>{label}</Text>,
    ErrorBoundary: RouteErrorBoundary,
  });
  function RootLayout() {
    return <Stack screenOptions={{ headerShown: false }} />;
  }
  const routes = () => ({
    _layout: { default: RootLayout, ErrorBoundary: RouteErrorBoundary },
    '(tabs)/_layout': { default: TabsLayout, ErrorBoundary: RouteErrorBoundary },
    '(tabs)/index': stub('Home screen'),
    '(tabs)/nutrition': stub('Nutrition screen'),
    '(tabs)/train': stub('Train screen'),
    '(tabs)/progress': fragile('Progress screen'),
    '(tabs)/profile': stub('Profile screen'),
    'scan/food': stub('Scanner screen'),
    'training/history': fragile('History screen'),
  });

  async function open(initialUrl: string, overrides: Record<string, unknown> = {}) {
    await act(async () => {
      renderRouter({ ...routes(), ...overrides } as never, { initialUrl });
    });
  }

  beforeEach(() => {
    crash.current = true;
  });

  it('keeps the tab bar working when one tab crashes', async () => {
    await open('/progress');
    expect(screen.getByText(ERROR_FALLBACK_COPY.title)).toBeOnTheScreen();
    expect(screen.queryByText('Progress screen')).toBeNull();
    expect(consoleError).toHaveBeenCalled();
    // The rest of the app still works: the bar is there and other tabs open.
    expect(screen.getByTestId('tab-bar')).toBeOnTheScreen();
    await press('tab-nutrition');
    expect(screen.getByText('Nutrition screen')).toBeOnTheScreen();
    expect(screen).toHavePathname('/nutrition');
  });

  it('renders the screen again on "Try again" once the problem is gone', async () => {
    await open('/progress');
    expect(screen.getByText(ERROR_FALLBACK_COPY.title)).toBeOnTheScreen();
    crash.current = false;
    await press('route-error-retry');
    expect(screen.getByText('Progress screen')).toBeOnTheScreen();
    expect(screen.queryByText(ERROR_FALLBACK_COPY.title)).toBeNull();
  });

  it('shows the fallback again if the screen still fails after "Try again"', async () => {
    await open('/progress');
    await press('route-error-retry');
    expect(screen.getByText(ERROR_FALLBACK_COPY.title)).toBeOnTheScreen();
    expect(screen.getByTestId('tab-bar')).toBeOnTheScreen();
  });

  it('goes to Home from a crashed screen', async () => {
    await open('/progress');
    await press('route-error-home');
    expect(screen).toHavePathname('/');
    expect(screen.getByText('Home screen')).toBeOnTheScreen();
  });

  it('catches a crash in a screen outside the tabs and returns Home from it', async () => {
    await open('/training/history');
    expect(screen.getByText(ERROR_FALLBACK_COPY.title)).toBeOnTheScreen();
    await press('route-error-home');
    expect(screen).toHavePathname('/');
    expect(screen.getByText('Home screen')).toBeOnTheScreen();
  });

  it('catches a crash in the root layout instead of closing the app', async () => {
    const rootCrash = { current: true };
    function CrashingRoot() {
      if (rootCrash.current) throw new Error(SECRET_DETAIL);
      return <RootLayout />;
    }
    await open('/', { _layout: { default: CrashingRoot, ErrorBoundary: RouteErrorBoundary } });
    expect(screen.getByText(ERROR_FALLBACK_COPY.title)).toBeOnTheScreen();
    rootCrash.current = false;
    await press('route-error-retry');
    expect(screen.getByText('Home screen')).toBeOnTheScreen();
  });
});

// The app's TypeScript config has no Node types (they would leak Node globals into app code), so
// the file-system helpers this test needs are typed here. Jest runs tests as CommonJS modules,
// which provides `__dirname`.
declare const __dirname: string;
const { readdirSync, readFileSync, statSync } = jest.requireActual<{
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { isDirectory(): boolean };
}>('fs');
const { join, relative } = jest.requireActual<{
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
}>('path');

describe('route coverage', () => {
  const APP_DIR = join(__dirname, '..', '..', '..', 'app');
  const EXPORT = /^export \{ ErrorBoundary \} from '@\/features\/errors';$/m;

  function routeFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === '__tests__' ? [] : routeFiles(path);
      return /\.tsx?$/.test(name) ? [path] : [];
    });
  }

  it('finds the route files', () => {
    expect(routeFiles(APP_DIR).length).toBeGreaterThanOrEqual(41);
  });

  it('exports the FITO error boundary from every route and layout', () => {
    const missing = routeFiles(APP_DIR)
      .filter((file) => !EXPORT.test(readFileSync(file, 'utf8')))
      .map((file) => relative(APP_DIR, file));
    expect(missing).toEqual([]);
  });
});
