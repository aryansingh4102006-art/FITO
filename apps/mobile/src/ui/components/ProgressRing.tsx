import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { colors, dataColors, gradients, motion } from '@/theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface ProgressRingProps {
  /** 0..1; values outside are clamped. */
  progress: number;
  size?: number;
  strokeWidth?: number;
  /** Use the lime→green gradient stroke (hero use only). */
  gradient?: boolean;
  color?: string;
  accessibilityLabel: string;
  children?: ReactNode;
  testID?: string;
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function ProgressRing({
  progress,
  size = 160,
  strokeWidth = 14,
  gradient = false,
  color = colors.primary,
  accessibilityLabel,
  children,
  testID,
}: ProgressRingProps) {
  const reduceMotion = useReducedMotion();
  const clamped = clampProgress(progress);
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const animated = useSharedValue(reduceMotion ? clamped : 0);

  useEffect(() => {
    animated.set(
      reduceMotion
        ? clamped
        : withTiming(clamped, { duration: motion.ring, easing: Easing.bezier(0.2, 0, 0, 1) }),
    );
  }, [animated, clamped, reduceMotion]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - animated.get()),
  }));

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id="ringGradient" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={gradients.primaryGlow[0]} />
            <Stop offset="1" stopColor={gradients.primaryGlow[1]} />
          </LinearGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={dataColors.neutral}
          strokeOpacity={0.45}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={gradient ? 'url(#ringGradient)' : color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={animatedProps}
          fill="none"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
