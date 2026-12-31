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
import { useKeyboardReveal } from './keyboard';

export interface ScreenProps {
  children: ReactNode;
  testID?: string;
  /** Static content (no scroll), e.g. for full-height empty states. */
  scroll?: boolean;
  /**
   * A form with text fields: on Android, pad above the keyboard and scroll the focused field into
   * view (see useKeyboardReveal). Off by default, so other screens keep their behaviour.
   */
  keyboard?: boolean;
}

/**
 * The status-bar inset sits on a container that does not scroll: the app draws edge to edge, so
 * an inset inside the scrolled content would scroll away and let content pass under the status
 * bar. The first element keeps the same offset (inset + space[4]) either way.
 */
export function Screen({ children, testID, scroll = true, keyboard = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const kb = useKeyboardReveal(scrollRef, keyboard && scroll);

  if (!scroll) {
    return (
      <View
        testID={testID}
        style={[styles.root, styles.content, { paddingTop: insets.top + space[4] }]}
      >
        {children}
      </View>
    );
  }
  const body = (
    <ScrollView
      ref={scrollRef}
      testID={testID}
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingTop: space[4] }]}
      showsVerticalScrollIndicator={false}
      {...(keyboard ? { keyboardShouldPersistTaps: 'handled' as const } : null)}
      {...kb.scrollProps}
    >
      {children}
    </ScrollView>
  );
  if (keyboard) {
    return (
      <KeyboardAvoidingView
        style={[styles.root, { paddingTop: insets.top }]}
        behavior={kb.behavior}
      >
        {body}
      </KeyboardAvoidingView>
    );
  }
  return <View style={[styles.root, { paddingTop: insets.top }]}>{body}</View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space[10],
    gap: layout.cardGap,
  },
});
