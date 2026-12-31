import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Text as RNText,
  TextInput,
  type ScrollViewInstance,
} from 'react-native';
import { renderScreen } from '@/test/render';
import { KEYBOARD_REVEAL_MARGIN, Screen, revealDelta, useKeyboardReveal } from '@/ui';

const realOS = Platform.OS;
afterEach(() => {
  Platform.OS = realOS;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** Captures the keyboard listeners and lets a test fire them. */
function fakeKeyboard() {
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const removed = jest.fn();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((
    event: string,
    listener: (e: unknown) => void,
  ) => {
    (listeners[event] ??= []).push(listener);
    return { remove: removed };
  }) as unknown as typeof Keyboard.addListener);
  const e = { endCoordinates: { screenX: 0, screenY: 1599, width: 1080, height: 813 } };
  return {
    show: () => act(async () => listeners.keyboardDidShow?.forEach((l) => l(e))),
    hide: () => act(async () => listeners.keyboardDidHide?.forEach((l) => l(e))),
    count: (event: string) => listeners[event]?.length ?? 0,
    removed,
  };
}

/** The props of every KeyboardAvoidingView rendered from here on. */
function kavProps() {
  const seen: { behavior?: string; style?: unknown }[] = [];
  const render = KeyboardAvoidingView.prototype.render;
  jest.spyOn(KeyboardAvoidingView.prototype, 'render').mockImplementation(function (
    this: KeyboardAvoidingView,
  ) {
    seen.push(this.props as { behavior?: string });
    return render.call(this);
  });
  return seen;
}

/** A scroll area at window y 100–1100 and a focused field at `fieldY` (136 tall). */
function fakeScroll(fieldY: number | null) {
  const scrollTo = jest.fn();
  const area = {
    measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
      cb(0, 100, 1080, 1000),
    scrollTo,
  };
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(
    (fieldY === null
      ? undefined
      : {
          measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
            cb(0, fieldY, 1000, 136),
        }) as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>,
  );
  const ref = createRef<ScrollViewInstance>() as { current: ScrollViewInstance | null };
  ref.current = area as unknown as ScrollViewInstance;
  return { ref, scrollTo };
}

describe('revealDelta', () => {
  const area = { y: 100, height: 1000 };
  it('scrolls down by what is hidden below, plus the margin', () => {
    expect(revealDelta(area, { y: 1000, height: 136 })).toBe(1136 + KEYBOARD_REVEAL_MARGIN - 1100);
  });
  it('scrolls up when the field is above the visible area', () => {
    expect(revealDelta(area, { y: 50, height: 136 })).toBe(-(100 + KEYBOARD_REVEAL_MARGIN - 50));
  });
  it('leaves a field that is fully visible', () => {
    expect(revealDelta(area, { y: 400, height: 136 })).toBe(0);
  });
});

describe('useKeyboardReveal on Android', () => {
  beforeEach(() => {
    Platform.OS = 'android';
  });

  it('pads above the keyboard and scrolls the focused field into view when it opens', async () => {
    const keyboard = fakeKeyboard();
    const { ref, scrollTo } = fakeScroll(1500); // under the keyboard
    const { result } = await renderHook(() => useKeyboardReveal(ref, true));
    expect(result.current.behavior).toBe('padding');

    await keyboard.show();
    expect(scrollTo).toHaveBeenCalledWith({
      y: 1500 + 136 + KEYBOARD_REVEAL_MARGIN - 1100,
      animated: true,
    });
  });

  it('adds the current scroll offset, and scrolls again after the padding shrinks the list', async () => {
    const keyboard = fakeKeyboard();
    const { ref, scrollTo } = fakeScroll(1500);
    const { result } = await renderHook(() => useKeyboardReveal(ref, true));
    const props = result.current.scrollProps as {
      onScroll: (e: unknown) => void;
      onLayout: () => void;
    };
    await act(async () => props.onScroll({ nativeEvent: { contentOffset: { y: 300 } } }));

    await keyboard.show();
    expect(scrollTo).toHaveBeenLastCalledWith({
      y: 300 + 1500 + 136 + KEYBOARD_REVEAL_MARGIN - 1100,
      animated: true,
    });
    await act(async () => props.onLayout());
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('does nothing once the keyboard has closed, or when no field is focused', async () => {
    const keyboard = fakeKeyboard();
    const { ref, scrollTo } = fakeScroll(1500);
    const { result } = await renderHook(() => useKeyboardReveal(ref, true));
    const props = result.current.scrollProps as { onLayout: () => void; onTouchEnd: () => void };

    await act(async () => props.onLayout()); // keyboard not open yet
    expect(scrollTo).not.toHaveBeenCalled();
    await keyboard.show();
    await keyboard.hide();
    await act(async () => props.onLayout());
    expect(scrollTo).toHaveBeenCalledTimes(1);

    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
    await keyboard.show();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('leaves a visible field where it is', async () => {
    const keyboard = fakeKeyboard();
    const { ref, scrollTo } = fakeScroll(500);
    await renderHook(() => useKeyboardReveal(ref, true));
    await keyboard.show();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('reveals the next field tapped while the keyboard stays open', async () => {
    jest.useFakeTimers();
    const keyboard = fakeKeyboard();
    const { ref, scrollTo } = fakeScroll(500);
    const { result } = await renderHook(() => useKeyboardReveal(ref, true));
    await keyboard.show();
    expect(scrollTo).not.toHaveBeenCalled();

    fakeScroll(1200); // focus moved to a field lower down
    await act(async () => {
      (result.current.scrollProps as { onTouchEnd: () => void }).onTouchEnd();
      jest.runAllTimers();
    });
    expect(scrollTo).toHaveBeenCalledWith({
      y: 1200 + 136 + KEYBOARD_REVEAL_MARGIN - 1100,
      animated: true,
    });
  });

  it('adds nothing when it is not enabled', async () => {
    const keyboard = fakeKeyboard();
    const { ref } = fakeScroll(1500);
    const { result } = await renderHook(() => useKeyboardReveal(ref, false));
    expect(keyboard.count('keyboardDidShow')).toBe(0);
    expect(result.current.behavior).toBeUndefined();
    expect(result.current.scrollProps).toEqual({});
  });

  it('removes its listeners on unmount', async () => {
    const keyboard = fakeKeyboard();
    const { ref } = fakeScroll(1500);
    const { unmount } = await renderHook(() => useKeyboardReveal(ref, true));
    await unmount();
    expect(keyboard.removed).toHaveBeenCalledTimes(2);
  });
});

describe('useKeyboardReveal on iOS', () => {
  it('keeps the screen’s own behaviour and adds no listeners', async () => {
    Platform.OS = 'ios';
    const keyboard = fakeKeyboard();
    const { ref } = fakeScroll(1500);
    const { result } = await renderHook(() => useKeyboardReveal(ref, true, 'padding'));
    expect(keyboard.count('keyboardDidShow')).toBe(0);
    expect(result.current.behavior).toBe('padding');
    expect(result.current.scrollProps).toEqual({});
  });
});

describe('Screen keyboard opt-in', () => {
  beforeEach(() => {
    Platform.OS = 'android';
  });

  it('is off by default: no KeyboardAvoidingView, no listeners, the same scroll props', async () => {
    const keyboard = fakeKeyboard();
    const kav = kavProps();
    await renderScreen(
      <Screen testID="s">
        <RNText>x</RNText>
      </Screen>,
    );
    expect(kav).toHaveLength(0);
    expect(keyboard.count('keyboardDidShow')).toBe(0);
    const list = screen.getByTestId('s');
    expect(list.props.keyboardShouldPersistTaps).toBeUndefined();
    expect(list.props.onScroll).toBeUndefined();
  });

  it('with `keyboard`, pads on Android and keeps the status-bar inset on the outer container', async () => {
    const keyboard = fakeKeyboard();
    const seen = kavProps();
    await renderScreen(
      <Screen testID="s" keyboard>
        <RNText>x</RNText>
      </Screen>,
    );
    const kav = seen.at(-1);
    expect(kav?.behavior).toBe('padding');
    expect(kav?.style).toEqual(expect.arrayContaining([{ paddingTop: 44 }]));
    // The KeyboardAvoidingView's own listener, and the reveal.
    expect(keyboard.count('keyboardDidShow')).toBe(2);
    expect(screen.getByTestId('s').props.keyboardShouldPersistTaps).toBe('handled');
    // The list layout still works with the extra handlers.
    await fireEvent(screen.getByTestId('s'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } },
    });
  });
});
