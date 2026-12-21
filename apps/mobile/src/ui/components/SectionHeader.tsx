import { ArrowRight } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { space } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { PressableScale } from '../primitives/PressableScale';
import { Text } from '../primitives/Text';

export interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  /** A lime icon before the title. */
  icon?: IconComponent;
  /** Adds an arrow after the action label ("View All →"). */
  actionArrow?: boolean;
  testID?: string;
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  icon,
  actionArrow = false,
  testID,
}: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.title}>
        {icon ? <Icon icon={icon} size={20} color="primary" /> : null}
        <Text variant="heading.md" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {actionLabel && onAction ? (
        <PressableScale
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={12}
          testID={testID ? `${testID}-action` : undefined}
          style={styles.action}
        >
          <Text variant="label.md" color="primary">
            {actionLabel}
          </Text>
          {actionArrow ? <Icon icon={ArrowRight} size={16} color="primary" /> : null}
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space[3],
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexShrink: 1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
});
