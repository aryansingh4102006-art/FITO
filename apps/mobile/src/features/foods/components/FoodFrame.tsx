import { useRef, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, space } from '@/theme';
import { useKeyboardReveal } from '@/ui';

export interface FoodFrameProps {
  children: ReactNode;
  /** Pinned above the bottom edge (the log button, the picked foods). */
  footer?: ReactNode;
  testID?: string;
  /**
   * A form with text fields: on Android too, pad above the keyboard and scroll the focused field
   * into view (see useKeyboardReveal). Off by default; iOS always pads.
   */
  keyboard?: boolean;
}

/** A scrolling food screen with an optional pinned footer that stays clear of the keyboard. */
export function FoodFrame({ children, footer, testID, keyboard = false }: FoodFrameProps) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const kb = useKeyboardReveal(scrollRef, keyboard, 'padding');
  // The status-bar inset is on the container that does not scroll, so content never passes under
  // the status bar; the first element stays at inset + space[4].
  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={kb.behavior}
      testID={testID}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.root}
        contentContainerStyle={[styles.content, { paddingTop: space[4] }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        {...kb.scrollProps}
      >
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space[3] }]}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space[8],
    gap: layout.cardGap,
  },
  footer: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space[3],
    gap: space[2],
    backgroundColor: colors.bgElevated,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
