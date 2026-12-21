import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { colors, gradients, motion, radius, space } from '@/theme';
import { Text } from '../primitives/Text';

export interface StepProgressProps {
  /** Zero-based index of the current step. */
  step: number;
  total: number;
  label?: string;
  testID?: string;
}

/** A glowing progress bar for multi-step flows, with "Step n of N" for screen readers. */
export function StepProgress({ step, total, label, testID }: StepProgressProps) {
  const reduceMotion = useReducedMotion();
  const fraction = Math.min(1, Math.max(0, (step + 1) / total));
  const progress = useSharedValue(fraction);

  useEffect(() => {
    progress.set(reduceMotion ? fraction : withTiming(fraction, { duration: motion.slow }));
  }, [fraction, reduceMotion, progress]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));

  return (
    <View
      testID={testID}
      style={styles.root}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step + 1} of ${total}${label ? `: ${label}` : ''}`}
      accessibilityValue={{ min: 1, max: total, now: step + 1 }}
    >
      <View style={styles.header}>
        <Text variant="label.sm" color="primary">
          {label ?? ''}
        </Text>
        <Text variant="label.sm" color="textMuted">
          {step + 1} / {total}
        </Text>
      </View>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, fillStyle]}>
          <LinearGradient
            colors={gradients.primaryGlow}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[2] },
  header: { flexDirection: 'row', justifyContent: 'space-between' },
  track: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.full,
    overflow: 'hidden',
    shadowColor: colors.primary,
    shadowOpacity: 0.6,
    shadowRadius: 8,
  },
});
