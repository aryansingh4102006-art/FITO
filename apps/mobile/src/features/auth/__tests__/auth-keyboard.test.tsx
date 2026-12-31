import { Keyboard, KeyboardAvoidingView, Platform, Text as RNText } from 'react-native';
import { renderScreen } from '@/test/render';
import { AuthScreen } from '../components/AuthScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen';
import { SignInScreen } from '../screens/SignInScreen';
import { SignUpScreen } from '../screens/SignUpScreen';

jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
}));

const realOS = Platform.OS;
afterEach(() => {
  Platform.OS = realOS;
  jest.restoreAllMocks();
});

/** Keyboard listeners are recorded, never fired. */
function fakeKeyboard() {
  return jest
    .spyOn(Keyboard, 'addListener')
    .mockImplementation((() => ({ remove: jest.fn() })) as unknown as typeof Keyboard.addListener);
}

/** The behaviour of every KeyboardAvoidingView rendered from here on, by testID. */
function kavProps() {
  const seen: { behavior?: string; testID?: string }[] = [];
  const render = KeyboardAvoidingView.prototype.render;
  jest.spyOn(KeyboardAvoidingView.prototype, 'render').mockImplementation(function (
    this: KeyboardAvoidingView,
  ) {
    seen.push(this.props as { behavior?: string; testID?: string });
    return render.call(this);
  });
  return (testID: string) => seen.filter((p) => p.testID === testID).at(-1)?.behavior;
}

describe('AuthScreen keyboard opt-in', () => {
  it('keeps no Android padding by default, and pads with `keyboard`', async () => {
    Platform.OS = 'android';
    const listeners = fakeKeyboard();
    const behavior = kavProps();
    const first = await renderScreen(
      <AuthScreen title="t" testID="a">
        <RNText>x</RNText>
      </AuthScreen>,
    );
    expect(behavior('a')).toBeUndefined();
    // Only the KeyboardAvoidingView's own listeners; the reveal hook adds none.
    const baseline = listeners.mock.calls.length;
    await first.unmount();
    listeners.mockClear();
    await renderScreen(
      <AuthScreen title="t" testID="a" keyboard>
        <RNText>x</RNText>
      </AuthScreen>,
    );
    expect(behavior('a')).toBe('padding');
    // The reveal hook adds one keyboardDidShow and one keyboardDidHide listener.
    expect(listeners.mock.calls.length).toBe(baseline + 2);
  });

  it('still pads on iOS either way', async () => {
    Platform.OS = 'ios';
    fakeKeyboard();
    const behavior = kavProps();
    await renderScreen(
      <AuthScreen title="t" testID="a">
        <RNText>x</RNText>
      </AuthScreen>,
    );
    expect(behavior('a')).toBe('padding');
  });

  it('is on for Reset password and Sign up only', async () => {
    Platform.OS = 'android';
    fakeKeyboard();
    const behavior = kavProps();
    const screens = [
      [<ResetPasswordScreen key="r" />, 'reset-password-screen', 'padding'],
      [<SignUpScreen key="u" />, 'sign-up-screen', 'padding'],
      [<SignInScreen key="i" />, 'sign-in-screen', undefined],
      [<ForgotPasswordScreen key="f" />, 'forgot-password-screen', undefined],
    ] as const;
    for (const [element, testID, expected] of screens) {
      const view = await renderScreen(element);
      expect([testID, behavior(testID)]).toEqual([testID, expected]);
      await view.unmount();
    }
  });
});
