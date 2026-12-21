import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { colors, motion, radius } from '@/theme';
import { clampProgress } from '@/ui';

/** A thin bar that fills once to its value (instantly under Reduce Motion). Decorative: the
 * numbers beside it carry the meaning. */
export function ProgressBar({ progress, color }: { progress: number; color: string }) {
  const reduceMotion = useReducedMotion();
  const target = clampProgress(progress);
  const value = useSharedValue(reduceMotion ? target : 0);

  useEffect(() => {
    value.set(
      reduceMotion
        ? target
        : withTiming(target, { duration: motion.ring, easing: Easing.bezier(0.2, 0, 0, 1) }),
    );
  }, [value, target, reduceMotion]);

  const fill = useAnimatedStyle(() => ({ width: `${value.get() * 100}%` }));

  return (
    <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no">
      <Animated.View style={[styles.fill, { backgroundColor: color }, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.full },
});
