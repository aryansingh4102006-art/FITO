import { useCallback, useEffect, useRef, type RefObject } from 'react';
import {
  Keyboard,
  Platform,
  TextInput,
  type KeyboardAvoidingViewProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

/**
 * Space (dp) kept below the focused field, above the keyboard or a pinned footer, and above it at
 * the top of the scroll area: enough for the one-line hint or error shown under a field.
 */
export const KEYBOARD_REVEAL_MARGIN = 40;

/**
 * How far to scroll so a field is fully inside the scroll area: positive scrolls down, negative
 * scrolls up, 0 leaves it. Both rectangles are in window coordinates.
 */
export function revealDelta(
  area: { y: number; height: number },
  field: { y: number; height: number },
  margin = KEYBOARD_REVEAL_MARGIN,
): number {
  const below = field.y + field.height + margin - (area.y + area.height);
  if (below > 0) return below;
  const above = area.y + margin - field.y;
  return above > 0 ? -above : 0;
}

/**
 * Keeps the focused field of a scrolling form above the keyboard on Android (the D4 approach).
 *
 * The app draws edge to edge, so Android no longer shrinks the window for the keyboard: a field in
 * the lower part of a form ends up under it. With `enabled`, the screen's KeyboardAvoidingView
 * pads above the keyboard on Android, and once the keyboard is open the focused field is scrolled
 * into view: when it opens, again when the padding has shrunk the scroll area (onLayout), and
 * when another field is tapped while it is open. iOS keeps the screen's own `iosBehavior`.
 * Off (`enabled` false), nothing changes on either platform.
 */
export function useKeyboardReveal(
  scrollRef: RefObject<ScrollViewInstance | null>,
  enabled: boolean,
  iosBehavior?: KeyboardAvoidingViewProps['behavior'],
) {
  const active = enabled && Platform.OS === 'android';
  const offset = useRef(0);
  const open = useRef(false);

  const reveal = useCallback(() => {
    const scroll = scrollRef.current;
    const field = TextInput.State.currentlyFocusedInput();
    if (!scroll || !field) return;
    scroll.measureInWindow((_ax, ay, _aw, ah) => {
      field.measureInWindow((_fx, fy, _fw, fh) => {
        const delta = revealDelta({ y: ay, height: ah }, { y: fy, height: fh });
        if (delta !== 0) {
          scroll.scrollTo({ y: Math.max(0, offset.current + delta), animated: true });
        }
      });
    });
  }, [scrollRef]);

  useEffect(() => {
    if (!active) return;
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      open.current = true;
      reveal();
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      open.current = false;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [active, reveal]);

  const revealIfOpen = useCallback(() => {
    if (open.current) reveal();
  }, [reveal]);

  if (!active) {
    return { behavior: Platform.OS === 'ios' ? iosBehavior : undefined, scrollProps: {} };
  }
  return {
    behavior: 'padding' as const,
    scrollProps: {
      onLayout: revealIfOpen,
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = e.nativeEvent.contentOffset.y;
      },
      scrollEventThrottle: 16,
      // Focus moves on touch release; reveal the newly focused field once it has it.
      onTouchEnd: () => setTimeout(revealIfOpen, 120),
    },
  };
}
