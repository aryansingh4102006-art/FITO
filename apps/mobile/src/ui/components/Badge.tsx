import { StyleSheet, View } from 'react-native';
import { colors, radius, space, type ColorToken } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export type BadgeTone = 'primary' | 'secondary' | 'neutral' | 'warning';

const TONES: Record<BadgeTone, { bg: string; fg: ColorToken }> = {
  primary: { bg: colors.primaryTint, fg: 'primary' },
  secondary: { bg: colors.secondaryTint, fg: 'secondary' },
  neutral: { bg: colors.cardPressed, fg: 'textSecondary' },
  warning: { bg: colors.cardPressed, fg: 'warning' },
};

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: IconComponent;
  testID?: string;
}

export function Badge({ label, tone = 'neutral', icon, testID }: BadgeProps) {
  const t = TONES[tone];
  return (
    <View testID={testID} style={[styles.badge, { backgroundColor: t.bg }]}>
      {icon ? <Icon icon={icon} size={16} color={t.fg} strokeWidth={2} /> : null}
      <Text variant="label.sm" color={t.fg}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space[1],
    paddingHorizontal: space[3],
    paddingVertical: 6,
    borderRadius: radius.full,
  },
});
