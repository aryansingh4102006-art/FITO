/**
 * The bottom bar with the real tabs layout (app/(tabs)/_layout.tsx) and stub screens: Home,
 * Nutrition, Scan, Progress and Profile on the bar; Train off the bar but still reachable.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Stack, router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { renderRouter } from 'expo-router/testing-library';
import { StyleSheet, Text } from 'react-native';
import TabsLayout from '@/app/(tabs)/_layout';
import { FitoTabBar, isHiddenTab, type FitoTabBarProps } from '@/features/navigation';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

const mockSession = { current: { status: 'signedIn' } as { status: string } };
jest.mock('@/lib/auth/useSession', () => ({ useSession: () => mockSession.current }));

const stub = (label: string) =>
  function Stub() {
    return <Text>{label}</Text>;
  };

function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

const ROUTES = {
  _layout: RootLayout,
  '(tabs)/_layout': TabsLayout,
  '(tabs)/index': stub('Home screen'),
  '(tabs)/nutrition': stub('Nutrition screen'),
  '(tabs)/train': stub('Train screen'),
  '(tabs)/progress': stub('Progress screen'),
  '(tabs)/profile': stub('Profile screen'),
  'scan/food': stub('Scanner screen'),
};

const TABS = ['home', 'nutrition', 'progress', 'profile'] as const;
const SCREENS = {
  home: 'Home screen',
  nutrition: 'Nutrition screen',
  progress: 'Progress screen',
  profile: 'Profile screen',
};

async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
}

async function open(initialUrl: string) {
  await act(async () => {
    renderRouter(ROUTES, { initialUrl });
  });
}

/** Labels of the bar's items, left to right (tabs and the Scan button). */
function barOrder(): string[] {
  const bar = screen.getByTestId('tab-bar');
  const labels: string[] = [];
  const walk = (node: { props?: Record<string, unknown>; children?: unknown[] }) => {
    const role = node.props?.accessibilityRole;
    if ((role === 'tab' || role === 'button') && typeof node.props?.accessibilityLabel === 'string')
      labels.push(node.props.accessibilityLabel);
    else
      for (const child of node.children ?? []) if (typeof child === 'object') walk(child as never);
  };
  walk(bar as never);
  return labels;
}

describe('bottom navigation', () => {
  beforeEach(() => {
    mockSession.current = { status: 'signedIn' };
  });

  it('shows Home, Nutrition, Scan, Progress and Profile, with no Train tab or floating button', async () => {
    await open('/');
    expect(barOrder()).toEqual(['Home', 'Nutrition', 'Scan', 'Progress', 'Profile']);
    expect(screen.queryByTestId('tab-train')).toBeNull();
    expect(screen.queryByLabelText('Train')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    // Scan is an ordinary tab item: same flex slot as the others, no absolute positioning.
    const scanStyle = StyleSheet.flatten(screen.getByTestId('tab-scan').props.style);
    const homeStyle = StyleSheet.flatten(screen.getByTestId('tab-home').props.style);
    expect(scanStyle).toEqual(homeStyle);
    expect(screen.getByText('Scan')).toBeOnTheScreen();
  });

  it('opens every tab and marks only that one active', async () => {
    await open('/');
    for (const tab of [...TABS.slice(1), 'home' as const]) {
      await press(`tab-${tab}`);
      expect(screen.getByText(SCREENS[tab])).toBeOnTheScreen();
      for (const other of TABS) {
        if (other === tab) expect(screen.getByTestId(`tab-${other}`)).toBeSelected();
        else expect(screen.getByTestId(`tab-${other}`)).not.toBeSelected();
      }
      expect(screen.getByTestId('tab-scan')).not.toBeSelected();
    }
    expect(screen).toHavePathname('/');
  });

  it('opens the existing scanner route from the Scan tab, and back returns to the tab', async () => {
    await open('/progress');
    await press('tab-scan');
    expect(screen).toHavePathname('/scan/food');
    expect(screen.getByText('Scanner screen')).toBeOnTheScreen();
    await act(async () => router.back());
    expect(screen).toHavePathname('/progress');
  });

  it('keeps the Train screen reachable from links, and back goes to Home', async () => {
    await open('/');
    await act(async () => router.navigate('/train'));
    expect(screen).toHavePathname('/train');
    expect(screen.getByText('Train screen')).toBeOnTheScreen();
    // The bar stays, with no tab marked active on Train.
    for (const tab of TABS) expect(screen.getByTestId(`tab-${tab}`)).not.toBeSelected();
    await act(async () => router.back());
    expect(screen).toHavePathname('/');
  });

  it('disables Scan without an account (development preview)', async () => {
    mockSession.current = { status: 'preview' };
    await open('/');
    expect(screen.getByTestId('tab-scan')).toBeDisabled();
    await press('tab-scan');
    expect(screen).toHavePathname('/');
  });
});

describe('FitoTabBar', () => {
  function props(overrides: Partial<FitoTabBarProps> = {}): FitoTabBarProps {
    const names = ['index', 'nutrition', 'train', 'progress', 'profile'];
    const routes = names.map((name) => ({ key: `${name}-key`, name }));
    const descriptors = Object.fromEntries(
      routes.map((r) => [
        r.key,
        {
          options: {
            title: r.name,
            tabBarButtonTestID: `tab-${r.name}`,
            ...(r.name === 'train' ? { tabBarItemStyle: { display: 'none' } } : {}),
          },
        },
      ]),
    ) as unknown as BottomTabBarProps['descriptors'];
    return {
      state: { index: 0, routes },
      descriptors,
      emitter: {
        emit: jest.fn(() => ({ defaultPrevented: false })),
      } as unknown as BottomTabBarProps['emitter'],
      navigateToTab: jest.fn(),
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      onScan: jest.fn(),
      ...overrides,
    };
  }

  it('pads the bar by the bottom inset, so gesture and button navigation never cover it', async () => {
    await act(async () => {
      render(<FitoTabBar {...props({ insets: { top: 0, right: 0, bottom: 34, left: 0 } })} />);
    });
    expect(StyleSheet.flatten(screen.getByTestId('tab-bar').props.style)).toMatchObject({
      paddingBottom: 34,
    });
  });

  it('skips hidden tabs and calls onScan from the Scan tab', async () => {
    const onScan = jest.fn();
    const p = props({ onScan });
    await act(async () => {
      render(<FitoTabBar {...p} />);
    });
    expect(screen.queryByTestId('tab-train')).toBeNull();
    await press('tab-scan');
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(p.navigateToTab).not.toHaveBeenCalled();
    expect(isHiddenTab({ tabBarItemStyle: { display: 'none' } } as never)).toBe(true);
    expect(isHiddenTab({} as never)).toBe(false);
  });

  it('lets a prevented tabPress stop navigation, as the stock bar does', async () => {
    const p = props({
      emitter: {
        emit: jest.fn(() => ({ defaultPrevented: true })),
      } as unknown as BottomTabBarProps['emitter'],
    });
    await act(async () => {
      render(<FitoTabBar {...p} />);
    });
    await press('tab-progress');
    expect(p.emitter.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'tabPress', target: 'progress-key' }),
    );
    expect(p.navigateToTab).not.toHaveBeenCalled();
  });
});
