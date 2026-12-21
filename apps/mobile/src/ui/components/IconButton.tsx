import { StyleSheet } from 'react-native';
import { colors, radius } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { PressableScale } from '../primitives/PressableScale';

export interface IconButtonProps {
  icon: IconComponent;
  /** Spoken label: the button has no visible text. */
  label: string;
  onPress: () => void;
  /** 40 or 48 pt (the 40 pt size keeps a 48 pt touch area through hitSlop). */
  size?: 40 | 48;
  variant?: 'default' | 'primary' | 'ghost';
  disabled?: boolean;
  testID?: string;
}

/** A round icon-only button (DESIGN_SYSTEM.md §7). */
export function IconButton({
  icon,
  label,
  onPress,
  size = 40,
  variant = 'default',
  disabled = false,
  testID,
}: IconButtonProps) {
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      pressedScale={0.9}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[
        styles.base,
        { width: size, height: size },
        variant === 'primary' && styles.primary,
        variant === 'ghost' && styles.ghost,
        disabled && styles.disabled,
      ]}
    >
      <Icon
        icon={icon}
        size={size === 48 ? 24 : 20}
        color={variant === 'primary' ? 'onPrimary' : 'textPrimary'}
      />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  ghost: { backgroundColor: colors.transparent, borderColor: colors.transparent },
  disabled: { opacity: 0.4 },
});
