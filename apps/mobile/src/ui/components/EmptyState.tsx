import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export interface EmptyStateProps {
  icon: IconComponent;
  title: string;
  message: string;
  action?: ReactNode;
  testID?: string;
}

export function EmptyState({ icon, title, message, action, testID }: EmptyStateProps) {
  return (
    <View testID={testID} style={styles.root}>
      <View style={styles.iconWrap}>
        <Icon icon={icon} size={28} color="primary" />
      </View>
      <Text variant="heading.md" align="center">
        {title}
      </Text>
      <Text variant="body.md" color="textSecondary" align="center" style={styles.message}>
        {message}
      </Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[8],
    paddingHorizontal: space[5],
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[1],
  },
  message: { maxWidth: 300 },
});
