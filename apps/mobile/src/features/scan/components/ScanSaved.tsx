import { MEAL_LABELS, type Meal, type Nutrients } from '@fito/shared';
import { BookOpen, Check, ScanLine } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatInteger } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { Button, Icon, Text } from '@/ui';
import { NutrientPills } from './NutrientPills';

export interface ScanSavedProps {
  meal: Meal;
  saved: Nutrients;
  dayKcal: number;
  onOpenDiary: () => void;
  onScanAnother: () => void;
}

export function ScanSaved({ meal, saved, dayKcal, onOpenDiary, onScanAnother }: ScanSavedProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + space[10], paddingBottom: insets.bottom + space[5] },
      ]}
      testID="scan-saved"
    >
      <View style={styles.body}>
        <Animated.View
          entering={reduceMotion ? undefined : ZoomIn.springify().damping(14)}
          style={styles.check}
        >
          <Icon icon={Check} size={28} rawColor={colors.onPrimary} strokeWidth={3} />
        </Animated.View>
        <Text variant="display.lg" align="center">
          Added to {MEAL_LABELS[meal]}
        </Text>
        <Text variant="body.lg" color="textSecondary" align="center" testID="scan-saved-summary">
          {formatInteger(saved.kcal)} kcal logged · {formatInteger(dayKcal)} kcal today
        </Text>
        <NutrientPills nutrients={saved} />
      </View>
      <View style={styles.actions}>
        <Button
          label="View today's diary"
          leftIcon={BookOpen}
          size="lg"
          onPress={onOpenDiary}
          testID="scan-open-diary"
        />
        <Button
          label="Scan another meal"
          leftIcon={ScanLine}
          variant="secondary"
          onPress={onScanAnother}
          testID="scan-another"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space[5] },
  body: { flex: 1, justifyContent: 'center', alignItems: 'stretch', gap: space[4] },
  check: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 0 32px rgba(163,230,53,0.35)',
    marginBottom: space[2],
  },
  actions: { gap: space[3] },
});
