import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, gradients, layout, radius } from '@/theme';
import { PressableScale } from '../primitives/PressableScale';

export type CardVariant = 'default' | 'accent' | 'hero';

export interface CardProps {
  children: ReactNode;
  variant?: CardVariant;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Inner padding; defaults to the standard card padding. */
  padding?: number;
}

export function Card({
  children,
  variant = 'default',
  onPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
  padding = layout.cardPadding,
}: CardProps) {
  const body = (
    <>
      {variant === 'hero' ? (
        <LinearGradient
          colors={gradients.heroCard}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={{ padding }}>{children}</View>
    </>
  );
  const cardStyle = [styles.base, variant !== 'default' && styles.accent, style];

  if (onPress) {
    return (
      <PressableScale
        testID={testID}
        onPress={onPress}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={cardStyle}
      >
        {body}
      </PressableScale>
    );
  }
  return (
    <View testID={testID} accessibilityLabel={accessibilityLabel} style={cardStyle}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  accent: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
});
