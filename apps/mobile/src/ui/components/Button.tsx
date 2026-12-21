import { ActivityIndicator, StyleSheet } from 'react-native';
import { colors, radius, space, touchTarget, type ColorToken } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { PressableScale } from '../primitives/PressableScale';
import { Text } from '../primitives/Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: IconComponent;
  accessibilityHint?: string;
  testID?: string;
}

const FG: Record<ButtonVariant, ColorToken> = {
  primary: 'onPrimary',
  secondary: 'textPrimary',
  ghost: 'primary',
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  leftIcon,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const inactive = disabled || loading;
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={[
        styles.base,
        size === 'lg' && styles.lg,
        styles[variant],
        inactive && styles.inactive,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors[FG[variant]]} />
      ) : (
        <>
          {leftIcon ? <Icon icon={leftIcon} size={18} color={FG[variant]} strokeWidth={2} /> : null}
          <Text variant="label.md" color={FG[variant]}>
            {label}
          </Text>
        </>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget,
    paddingHorizontal: space[5],
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
  },
  lg: { minHeight: 56, borderRadius: radius.lg },
  primary: { backgroundColor: colors.primary },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  ghost: { backgroundColor: colors.transparent },
  inactive: { opacity: 0.5 },
});
