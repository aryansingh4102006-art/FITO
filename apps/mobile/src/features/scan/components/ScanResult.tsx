import { MEAL_LABELS, MEALS, type ConfidenceLevel, type Meal } from '@fito/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Camera, Check, SearchX, Sparkles, X } from 'lucide-react-native';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatInteger } from '@/lib/format';
import { colors, gradients, motion, radius, space } from '@/theme';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  PressableScale,
  SegmentedControl,
  Text,
} from '@/ui';
import { draftTotals, type DraftErrors, type DraftItem, type ScanDraft } from '../draft';
import { NutrientPills } from './NutrientPills';
import { CONFIDENCE_COPY, ScanItemCard } from './ScanItemCard';

const MEAL_OPTIONS = MEALS.map((value) => ({ value, label: MEAL_LABELS[value] }));

export interface ScanResultProps {
  photoUri: string;
  draft: ScanDraft;
  foodDetected: boolean;
  notes: string | null;
  overallConfidence: ConfidenceLevel | null;
  meal: Meal;
  errors: DraftErrors | null;
  saving: boolean;
  saveError: string | null;
  onChangeItem: (id: string, patch: Partial<DraftItem>) => void;
  onChangeMeal: (meal: Meal) => void;
  onSave: () => void;
  onRetake: () => void;
  onClose: () => void;
}

export function ScanResult({
  photoUri,
  draft,
  foodDetected,
  notes,
  overallConfidence,
  meal,
  errors,
  saving,
  saveError,
  onChangeItem,
  onChangeMeal,
  onSave,
  onRetake,
  onClose,
}: ScanResultProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const enter = (i: number) =>
    reduceMotion ? undefined : FadeInDown.duration(motion.slow).delay(70 * i);
  const totals = draftTotals(draft);
  const included = draft.items.filter((i) => i.included).length;

  const hero = (
    <View style={styles.hero}>
      <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <LinearGradient colors={gradients.photoScrim} style={StyleSheet.absoluteFill} />
      <View style={[styles.heroTop, { paddingTop: insets.top + space[3] }]}>
        <PressableScale
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close scanner"
          hitSlop={8}
          style={styles.close}
          testID="scan-result-close"
        >
          <Icon icon={X} size={20} />
        </PressableScale>
      </View>
      <View style={styles.heroBottom}>
        <Badge label="AI estimate" icon={Sparkles} tone="primary" />
        {overallConfidence ? (
          <Badge
            label={CONFIDENCE_COPY[overallConfidence].label}
            tone={CONFIDENCE_COPY[overallConfidence].tone}
            testID="scan-overall-confidence"
          />
        ) : null}
      </View>
    </View>
  );

  if (!foodDetected) {
    return (
      <View style={styles.root} testID="scan-no-food">
        {hero}
        <View style={[styles.content, styles.noFood]}>
          <EmptyState
            icon={SearchX}
            title="No food found"
            message={
              notes ??
              "FITO couldn't spot food in this photo. Try again with the whole plate in view and good light."
            }
          />
          <Button
            label="Retake photo"
            leftIcon={Camera}
            size="lg"
            onPress={onRetake}
            testID="scan-retake"
          />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="scan-result"
    >
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + space[6] }}
        keyboardShouldPersistTaps="handled"
      >
        {hero}
        <View style={styles.content}>
          <Animated.View entering={enter(0)}>
            <Card variant="hero" testID="scan-totals">
              <Text variant="label.sm" color="primary">
                This meal
              </Text>
              <View style={styles.totalRow}>
                <Text variant="display.xl" testID="scan-total-kcal">
                  {formatInteger(totals.kcal)}
                </Text>
                <Text variant="label.md" color="textSecondary">
                  kcal · {included} {included === 1 ? 'item' : 'items'}
                </Text>
              </View>
              <NutrientPills nutrients={totals} testID="scan-total-macros" />
            </Card>
          </Animated.View>

          {notes ? (
            <Text variant="body.sm" color="textSecondary" testID="scan-notes">
              {notes}
            </Text>
          ) : null}

          <Animated.View entering={enter(1)} style={styles.section}>
            <Text variant="heading.sm">Save to</Text>
            <SegmentedControl
              options={MEAL_OPTIONS}
              value={meal}
              onChange={onChangeMeal}
              accessibilityLabel="Meal"
              testID="scan-meal"
            />
          </Animated.View>

          <View style={styles.section}>
            <Text variant="heading.sm">Check each item</Text>
            {draft.items.map((item, i) => (
              <Animated.View key={item.id} entering={enter(2 + i)}>
                <ScanItemCard
                  item={item}
                  errors={errors?.items[item.id]}
                  onChange={(patch) => onChangeItem(item.id, patch)}
                />
              </Animated.View>
            ))}
          </View>

          <Text variant="body.sm" color="textMuted">
            AI estimates can be off, especially for oil, ghee and portion size. Adjust anything that
            looks wrong before saving. Not medical advice.
          </Text>

          {errors?.form || saveError ? (
            <Text variant="body.md" color="danger" testID="scan-save-error">
              {errors?.form ?? saveError}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Button
              label={`Save to ${MEAL_LABELS[meal]} · ${formatInteger(totals.kcal)} kcal`}
              leftIcon={Check}
              size="lg"
              loading={saving}
              onPress={onSave}
              testID="scan-save"
            />
            <Button
              label="Retake photo"
              leftIcon={Camera}
              variant="secondary"
              onPress={onRetake}
              testID="scan-retake"
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  hero: { height: 280, backgroundColor: colors.card, justifyContent: 'space-between' },
  heroTop: { paddingHorizontal: space[5], flexDirection: 'row', justifyContent: 'flex-end' },
  heroBottom: { flexDirection: 'row', gap: space[2], padding: space[5] },
  close: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { paddingHorizontal: space[5], paddingTop: space[5], gap: space[5] },
  noFood: { flex: 1, justifyContent: 'center' },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space[2],
    marginTop: space[1],
    marginBottom: space[4],
  },
  section: { gap: space[3] },
  actions: { gap: space[3] },
});
