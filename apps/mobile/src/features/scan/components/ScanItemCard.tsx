import type { ConfidenceLevel } from '@fito/shared';
import { Info, Minus, Plus, Trash2, Undo2 } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { formatInteger } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { Badge, Card, Icon, PressableScale, Text, TextField, type BadgeTone } from '@/ui';
import { itemNutrients, stepGrams, type DraftItem } from '../draft';
import { NutrientPills } from './NutrientPills';

export const CONFIDENCE_COPY: Record<ConfidenceLevel, { label: string; tone: BadgeTone }> = {
  high: { label: 'High confidence', tone: 'primary' },
  medium: { label: 'Medium confidence', tone: 'neutral' },
  low: { label: 'Low confidence', tone: 'warning' },
};

export interface ScanItemCardProps {
  item: DraftItem;
  errors?: { name?: string; grams?: string };
  onChange: (patch: Partial<DraftItem>) => void;
}

/** One detected food: editable name and grams, its nutrition, and how sure the AI is. */
export function ScanItemCard({ item, errors, onChange }: ScanItemCardProps) {
  const reduceMotion = useReducedMotion();
  const nutrients = itemNutrients(item);
  const confidence = CONFIDENCE_COPY[item.confidenceLevel];
  const testID = `scan-item-${item.id}`;

  if (!item.included) {
    return (
      <Card testID={testID}>
        <View style={styles.removedRow}>
          <Text variant="body.md" color="textMuted" style={styles.flex} numberOfLines={1}>
            {item.name || item.aiName} · removed
          </Text>
          <PressableScale
            onPress={() => onChange({ included: true })}
            accessibilityRole="button"
            accessibilityLabel={`Add ${item.name || item.aiName} back`}
            style={styles.textButton}
            testID={`${testID}-restore`}
          >
            <Icon icon={Undo2} size={16} color="primary" />
            <Text variant="label.md" color="primary">
              Undo
            </Text>
          </PressableScale>
        </View>
      </Card>
    );
  }

  return (
    <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(220)}>
      <Card testID={testID}>
        <View style={styles.gap}>
          <View style={styles.header}>
            <Badge
              label={confidence.label}
              tone={confidence.tone}
              testID={`${testID}-confidence`}
            />
            <PressableScale
              onPress={() => onChange({ included: false })}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.name || item.aiName}`}
              hitSlop={8}
              style={styles.iconButton}
              testID={`${testID}-remove`}
            >
              <Icon icon={Trash2} size={18} color="textSecondary" />
            </PressableScale>
          </View>

          <TextField
            label="Food"
            value={item.name}
            onChangeText={(name) => onChange({ name })}
            error={errors?.name}
            helper={item.name.trim() !== item.aiName ? `AI saw: ${item.aiName}` : undefined}
            autoCapitalize="sentences"
            maxLength={80}
            testID={`${testID}-name`}
          />

          <View>
            <Text variant="label.sm" color="textSecondary">
              Quantity · AI estimate {item.aiPortion}
            </Text>
            <View style={styles.stepper}>
              <StepButton
                icon={Minus}
                label="Less"
                onPress={() => onChange({ gramsText: stepGrams(item, -10) })}
                testID={`${testID}-less`}
              />
              <View style={styles.gramsField}>
                <TextField
                  label="Grams"
                  value={item.gramsText}
                  onChangeText={(gramsText) =>
                    onChange({ gramsText: gramsText.replace(/\D/g, '') })
                  }
                  keyboardType="number-pad"
                  inputMode="numeric"
                  maxLength={4}
                  error={errors?.grams}
                  testID={`${testID}-grams`}
                />
              </View>
              <StepButton
                icon={Plus}
                label="More"
                onPress={() => onChange({ gramsText: stepGrams(item, 10) })}
                testID={`${testID}-more`}
              />
            </View>
          </View>

          <View style={styles.kcalRow}>
            <Text variant="display.lg" testID={`${testID}-kcal`}>
              {formatInteger(nutrients.kcal)}
            </Text>
            <Text variant="label.sm" color="textSecondary">
              kcal
            </Text>
          </View>
          <NutrientPills nutrients={nutrients} testID={`${testID}-macros`} />

          {item.uncertainty ? (
            <View style={styles.uncertainty}>
              <Icon icon={Info} size={16} color="textSecondary" />
              <Text variant="body.sm" color="textSecondary" style={styles.flex}>
                {item.uncertainty}
              </Text>
            </View>
          ) : null}
        </View>
      </Card>
    </Animated.View>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: typeof Minus;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, 10 grams`}
      style={styles.step}
      testID={testID}
    >
      <Icon icon={icon} size={20} color="primary" />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space[4] },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: { flexDirection: 'row', alignItems: 'flex-end', gap: space[3], marginTop: space[2] },
  gramsField: { flex: 1 },
  step: {
    width: 48,
    height: 48,
    marginBottom: 20,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kcalRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[2] },
  uncertainty: {
    flexDirection: 'row',
    gap: space[2],
    padding: space[3],
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
  },
  removedRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  textButton: { flexDirection: 'row', alignItems: 'center', gap: space[1], padding: space[2] },
});
