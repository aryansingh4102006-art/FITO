import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space } from '@/theme';
import { Button, Text } from '@/ui';
import { ScanFrame } from './ScanFrame';

/** What the server is doing, in order. Shown while the real request is in flight. */
export const ANALYSIS_STEPS = [
  'Finding each dish',
  'Estimating portions',
  'Working out nutrition',
] as const;
const STEP_MS = 2600;

export interface ScanAnalysingProps {
  photoUri: string;
  onCancel: () => void;
}

export function ScanAnalysing({ photoUri, onCancel }: ScanAnalysingProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(
      () => setStep((s) => Math.min(s + 1, ANALYSIS_STEPS.length - 1)),
      STEP_MS,
    );
    return () => clearInterval(timer);
  }, []);

  const frame = Math.min(width - space[8] * 2, 360);
  return (
    <View style={styles.root} testID="scan-analysing">
      <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      <View style={styles.center}>
        <ScanFrame size={frame} scanning />
      </View>
      <View
        style={[styles.panel, { paddingBottom: insets.bottom + space[5] }]}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Analysing your meal"
        accessibilityValue={{ text: ANALYSIS_STEPS[step] }}
      >
        <View style={styles.status}>
          <ActivityIndicator color={colors.primary} />
          <Text variant="heading.md">Analysing your meal</Text>
        </View>
        <Animated.View key={step} entering={reduceMotion ? undefined : FadeIn.duration(220)}>
          <Text variant="body.md" color="textSecondary" testID="scan-analysing-step">
            {ANALYSIS_STEPS[step]}…
          </Text>
        </Animated.View>
        <View style={styles.dots}>
          {ANALYSIS_STEPS.map((label, i) => (
            <View key={label} style={[styles.dot, i <= step && styles.dotOn]} />
          ))}
        </View>
        <Button label="Cancel" variant="ghost" onPress={onCancel} testID="scan-cancel" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  dim: { backgroundColor: colors.overlay },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  panel: {
    backgroundColor: colors.bgElevated,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    padding: space[5],
    gap: space[2],
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  dots: { flexDirection: 'row', gap: space[2], marginVertical: space[2] },
  dot: { flex: 1, height: 4, borderRadius: radius.full, backgroundColor: colors.border },
  dotOn: { backgroundColor: colors.primary },
});
