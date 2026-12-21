import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, space } from '@/theme';

export interface ScreenProps {
  children: ReactNode;
  testID?: string;
  /** Static content (no scroll), e.g. for full-height empty states. */
  scroll?: boolean;
}

export function Screen({ children, testID, scroll = true }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const contentStyle = [styles.content, { paddingTop: insets.top + space[4] }];

  if (!scroll) {
    return (
      <View testID={testID} style={[styles.root, contentStyle]}>
        {children}
      </View>
    );
  }
  return (
    <ScrollView
      testID={testID}
      style={styles.root}
      contentContainerStyle={contentStyle}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space[10],
    gap: layout.cardGap,
  },
});
