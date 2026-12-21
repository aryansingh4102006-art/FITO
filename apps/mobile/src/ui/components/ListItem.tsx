import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { space, touchTarget } from '@/theme';
import { Icon } from '../primitives/Icon';
import { PressableScale } from '../primitives/PressableScale';
import { Text } from '../primitives/Text';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: string;
  onPress?: () => void;
  testID?: string;
}

export function ListItem({ title, subtitle, leading, trailing, onPress, testID }: ListItemProps) {
  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <Text variant="label.md">{title}</Text>
        {subtitle ? (
          <Text variant="body.sm" color="textSecondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <Text variant="numeric.md">{trailing}</Text> : null}
      {onPress ? <Icon icon={ChevronRight} size={18} color="textMuted" /> : null}
    </>
  );

  if (onPress) {
    return (
      <PressableScale
        testID={testID}
        onPress={onPress}
        accessibilityLabel={title}
        style={styles.row}
      >
        {content}
      </PressableScale>
    );
  }
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={[title, subtitle, trailing].filter(Boolean).join(', ')}
      style={styles.row}
    >
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[2],
  },
  text: { flex: 1, gap: 2 },
});
