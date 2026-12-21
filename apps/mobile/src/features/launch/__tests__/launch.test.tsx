import { act, screen } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { isWorkletFunction } from 'react-native-worklets';
import {
  LAUNCH_MESSAGES,
  LAUNCH_TAGLINE,
  LaunchScreen,
  launchMessageAt,
  SLOW_LAUNCH_MESSAGE,
} from '@/features/launch';
import { riseStyle } from '@/features/launch/LaunchScreen';
import { renderScreen as render } from '@/test/render';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

let mockReduceMotion = false;
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    useReducedMotion: () => mockReduceMotion,
  };
});

afterEach(() => {
  mockReduceMotion = false;
});

describe('launchMessageAt', () => {
  it('rotates through the messages, then admits a slow start', () => {
    expect(launchMessageAt(0)).toBe(LAUNCH_MESSAGES[0]);
    expect(launchMessageAt(2199)).toBe(LAUNCH_MESSAGES[0]);
    expect(launchMessageAt(2200)).toBe(LAUNCH_MESSAGES[1]);
    expect(launchMessageAt(4400)).toBe(LAUNCH_MESSAGES[2]);
    expect(launchMessageAt(6000)).toBe(SLOW_LAUNCH_MESSAGE);
    expect(launchMessageAt(60_000)).toBe(SLOW_LAUNCH_MESSAGE);
    expect(launchMessageAt(-5)).toBe(LAUNCH_MESSAGES[0]);
  });
});

describe('LaunchScreen', () => {
  it('shows the brand, tagline and an accessible loading state', async () => {
    await render(<LaunchScreen />);
    expect(screen.getByText('FITO')).toBeOnTheScreen();
    expect(screen.getByText(LAUNCH_TAGLINE[0], { exact: false })).toBeOnTheScreen();
    expect(screen.getByText(LAUNCH_TAGLINE[1])).toBeOnTheScreen();
    const root = screen.getByTestId('launch-screen');
    expect(root.props.accessibilityRole).toBe('progressbar');
    expect(root.props.accessibilityLabel).toBe('Loading FITO');
    expect(root.props.accessibilityState).toEqual({ busy: true });
  });

  it('rotates its message while loading and says so when start-up is slow', async () => {
    await render(<LaunchScreen />);
    expect(screen.getByText(LAUNCH_MESSAGES[0])).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(2200);
    });
    expect(screen.getByText(LAUNCH_MESSAGES[1])).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(2200);
    });
    expect(screen.getByText(LAUNCH_MESSAGES[2])).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(1600);
    });
    expect(screen.getByText(SLOW_LAUNCH_MESSAGE)).toBeOnTheScreen();
  });

  it('fades out and reports when it is done, without blocking touches meanwhile', async () => {
    const onExited = jest.fn();
    await render(<LaunchScreen exiting onExited={onExited} />);
    expect(screen.getByTestId('launch-screen').props.pointerEvents).toBe('none');
    expect(onExited).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(320);
    });
    expect(onExited).toHaveBeenCalledTimes(1);
  });

  it('runs under reduced motion: final state, no exit animation to wait for', async () => {
    mockReduceMotion = true;
    const onExited = jest.fn();
    await render(<LaunchScreen exiting onExited={onExited} />);
    expect(screen.getByText('FITO')).toBeOnTheScreen();
    expect(onExited).toHaveBeenCalledTimes(1);
  });
});

describe('riseStyle', () => {
  // Regression: a plain helper called from useAnimatedStyle reaches the UI runtime as a Remote
  // Function and crashes on Android ("Tried to synchronously call a Remote Function").
  it('is a worklet, so animated styles can call it on the UI runtime', () => {
    expect(isWorkletFunction(riseStyle)).toBe(true);
  });

  it('fades in while rising 10 px into place', () => {
    const at = (value: number) => riseStyle({ get: () => value } as Reanimated.SharedValue<number>);
    expect(at(0)).toEqual({ opacity: 0, transform: [{ translateY: 10 }] });
    expect(at(0.5)).toEqual({ opacity: 0.5, transform: [{ translateY: 5 }] });
    expect(at(1)).toEqual({ opacity: 1, transform: [{ translateY: 0 }] });
  });
});
