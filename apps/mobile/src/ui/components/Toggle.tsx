import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { colors, dataColors, motion, radius, touchTarget } from '@/theme';

export interface ToggleProps {
  /** The current value. Shown as is: the caller decides when it changes. */
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  disabled?: boolean;
  /** Shows a spinner in the knob and ignores presses while a change is being saved. */
  busy?: boolean;
  testID?: string;
}

const TRACK_W = 56;
const TRACK_H = 32;
const KNOB = 26;
const INSET = (TRACK_H - KNOB) / 2;
const TRAVEL = TRACK_W - KNOB - INSET * 2;

/**
 * An ON/OFF switch: lime track when on, muted grey when off. The whole 64 × 48 dp area is the
 * touch target, and it reads as a switch with its on/off state to screen readers.
 */
export function Toggle({
  value,
  onValueChange,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  busy = false,
  testID,
}: ToggleProps) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    const target = value ? 1 : 0;
    progress.set(reduceMotion ? target : withTiming(target, { duration: motion.base }));
  }, [value, reduceMotion, progress]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.get(), [0, 1], [dataColors.neutral, colors.primary]),
  }));
  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.get() * TRAVEL }],
    backgroundColor: interpolateColor(
      progress.get(),
      [0, 1],
      [colors.textSecondary, colors.onPrimary],
    ),
  }));

  const inactive = disabled || busy;
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        if (!inactive) onValueChange(!value);
      }}
      disabled={inactive}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled: inactive, busy }}
      hitSlop={8}
      style={styles.target}
    >
      <Animated.View style={[styles.track, trackStyle, disabled && !busy && styles.dimmed]}>
        <Animated.View style={[styles.knob, knobStyle]}>
          {busy ? (
            <ActivityIndicator
              size="small"
              color={value ? colors.primary : colors.bg}
              testID={testID ? `${testID}-busy` : undefined}
            />
          ) : null}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    minWidth: 64,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: radius.full,
    padding: INSET,
    justifyContent: 'center',
  },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: { opacity: 0.5 },
});
