import { screen } from '@testing-library/react-native';
import { Keyboard, KeyboardAvoidingView, Platform, Text as RNText } from 'react-native';
import { renderScreen } from '@/test/render';
import { FoodFrame } from '../components/FoodFrame';

const realOS = Platform.OS;
afterEach(() => {
  Platform.OS = realOS;
  jest.restoreAllMocks();
});

/** Keyboard listeners are recorded, never fired. */
function fakeKeyboard() {
  jest
    .spyOn(Keyboard, 'addListener')
    .mockImplementation((() => ({ remove: jest.fn() })) as unknown as typeof Keyboard.addListener);
}

/** The props of every KeyboardAvoidingView rendered from here on. */
function kavProps() {
  const seen: { behavior?: string }[] = [];
  const render = KeyboardAvoidingView.prototype.render;
  jest.spyOn(KeyboardAvoidingView.prototype, 'render').mockImplementation(function (
    this: KeyboardAvoidingView,
  ) {
    seen.push(this.props as { behavior?: string });
    return render.call(this);
  });
  return seen;
}

describe('FoodFrame keyboard opt-in', () => {
  it('keeps no Android padding by default, and pads with `keyboard`', async () => {
    Platform.OS = 'android';
    fakeKeyboard();
    const seen = kavProps();
    const first = await renderScreen(
      <FoodFrame testID="f">
        <RNText>x</RNText>
      </FoodFrame>,
    );
    expect(seen.at(-1)?.behavior).toBeUndefined();
    expect(screen.getByTestId('f').props.behavior).toBeUndefined();
    await first.unmount();
    await renderScreen(
      <FoodFrame testID="f" keyboard>
        <RNText>x</RNText>
      </FoodFrame>,
    );
    expect(seen.at(-1)?.behavior).toBe('padding');
  });

  it('still pads on iOS either way', async () => {
    Platform.OS = 'ios';
    fakeKeyboard();
    const seen = kavProps();
    await renderScreen(
      <FoodFrame testID="f">
        <RNText>x</RNText>
      </FoodFrame>,
    );
    expect(seen.at(-1)?.behavior).toBe('padding');
  });
});
