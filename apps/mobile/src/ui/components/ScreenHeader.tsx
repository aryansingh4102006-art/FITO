import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '@/theme';
import { Text } from '../primitives/Text';

export interface ScreenHeaderProps {
  eyebrow?: string;
  title: string;
  trailing?: ReactNode;
}

export function ScreenHeader({ eyebrow, title, trailing }: ScreenHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        {eyebrow ? (
          <Text variant="label.sm" color="textMuted">
            {eyebrow}
          </Text>
        ) : null}
        <Text variant="display.lg" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: space[2],
  },
  text: { flex: 1, gap: space[1] },
});
