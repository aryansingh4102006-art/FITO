import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { colors, radius, space } from '@/theme';
import { Text } from '../primitives/Text';

export interface SegmentedControlProps<T extends string> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  testID?: string;
}

/** Two to four mutually exclusive options with a sliding highlight. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  testID,
}: SegmentedControlProps<T>) {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const segment = width / options.length;
  const offset = useSharedValue(0);

  useEffect(() => {
    const target = index * segment;
    offset.set(reduceMotion ? target : withSpring(target, { damping: 20, stiffness: 240 }));
  }, [index, segment, reduceMotion, offset]);

  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={styles.root}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - PADDING * 2)}
    >
      {segment > 0 ? (
        <Animated.View style={[styles.thumb, { width: segment }, thumbStyle]} />
      ) : null}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            style={styles.segment}
            testID={testID ? `${testID}-${option.value}` : undefined}
          >
            <Text variant="label.md" color={selected ? 'onPrimary' : 'textSecondary'}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PADDING = space[1];

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    padding: PADDING,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  thumb: {
    position: 'absolute',
    top: PADDING,
    bottom: PADDING,
    left: PADDING,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
});
