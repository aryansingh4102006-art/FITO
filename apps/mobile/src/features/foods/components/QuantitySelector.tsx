import {
  FOOD_DB_LIMITS,
  FOOD_LIMITS,
  resolvePortion,
  type FoodServing,
  type Portion,
} from '@fito/shared';
import { Minus, Plus } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space, touchTarget } from '@/theme';
import { Chip, Icon, PressableScale, Text, TextField } from '@/ui';

/** The quantity being picked. `text` is what is typed in grams mode; it may be empty. */
export interface Quantity {
  unit: string;
  amount: number;
  text: string;
}

export function quantityFrom(portion: Portion): Quantity {
  return { ...portion, text: String(portion.amount) };
}

/** The portion a quantity stands for, or null while the grams field is empty or invalid. */
export function quantityPortion(q: Quantity): Portion | null {
  if (q.unit !== 'g') return { unit: q.unit, amount: q.amount };
  const grams = Number(q.text);
  if (!q.text || !Number.isInteger(grams)) return null;
  if (grams < FOOD_LIMITS.gramsMin || grams > FOOD_LIMITS.gramsMax) return null;
  return { unit: 'g', amount: grams };
}

const fraction = (amount: number) => {
  const whole = Math.floor(amount);
  const part = ['', '¼', '½', '¾'][Math.round((amount - whole) * 4)] ?? '';
  return whole === 0 ? part || '0' : `${whole}${part}`;
};

/** Servings step by a half; below one, by a quarter. */
export function stepServing(amount: number, direction: 1 | -1): number {
  const step = amount < 1 || (amount === 1 && direction < 0) ? 0.25 : 0.5;
  const next = Math.round((amount + step * direction) * 4) / 4;
  return Math.min(FOOD_DB_LIMITS.servingAmountMax, Math.max(FOOD_DB_LIMITS.servingAmountMin, next));
}

const GRAM_PRESETS = [50, 100, 150, 200, 250];

export interface QuantitySelectorProps {
  servings: readonly FoodServing[];
  value: Quantity;
  onChange: (value: Quantity) => void;
  error?: string;
  testID?: string;
}

/** Pick a serving ("1 roti", "1 cup") or grams, and how many. */
export function QuantitySelector({
  servings,
  value,
  onChange,
  error,
  testID = 'quantity',
}: QuantitySelectorProps) {
  const current = quantityPortion(value);
  const grams = current ? resolvePortion(servings, current) : null;

  // Switching unit keeps roughly the same amount of food.
  const switchTo = (unit: string) => {
    if (unit === value.unit) return;
    const g = grams?.ok ? grams.grams : 100;
    if (unit === 'g') {
      const rounded = Math.min(FOOD_LIMITS.gramsMax, Math.max(1, Math.round(g)));
      onChange({ unit, amount: rounded, text: String(rounded) });
      return;
    }
    const serving = servings.find((s) => s.id === unit);
    const amount = serving
      ? Math.min(
          FOOD_DB_LIMITS.servingAmountMax,
          Math.max(0.25, Math.round((g / serving.grams) * 4) / 4),
        )
      : 1;
    onChange({ unit, amount, text: String(amount) });
  };

  const stepGrams = (direction: 1 | -1) => {
    const base = current?.amount ?? 0;
    const next = Math.min(FOOD_LIMITS.gramsMax, Math.max(1, base + 10 * direction));
    onChange({ unit: 'g', amount: next, text: String(next) });
  };

  return (
    <View style={styles.root} testID={testID}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.units}
        keyboardShouldPersistTaps="handled"
      >
        {servings.map((s) => (
          <Chip
            key={s.id}
            label={s.label}
            mode="single"
            selected={value.unit === s.id}
            onPress={() => switchTo(s.id)}
            accessibilityLabel={`${s.label}, ${s.grams} grams`}
            testID={`${testID}-unit-${s.id}`}
          />
        ))}
        <Chip
          label="Grams"
          mode="single"
          selected={value.unit === 'g'}
          onPress={() => switchTo('g')}
          testID={`${testID}-unit-g`}
        />
      </ScrollView>

      <View style={styles.stepper}>
        <StepButton
          icon={Minus}
          label="Less"
          disabled={value.unit !== 'g' && value.amount <= FOOD_DB_LIMITS.servingAmountMin}
          onPress={() =>
            value.unit === 'g'
              ? stepGrams(-1)
              : onChange({ ...value, amount: stepServing(value.amount, -1) })
          }
          testID={`${testID}-less`}
        />
        <View style={styles.amount}>
          {value.unit === 'g' ? (
            <TextField
              label="Grams"
              value={value.text}
              onChangeText={(text) => {
                const digits = text.replace(/\D/g, '').slice(0, 4);
                onChange({ unit: 'g', amount: Number(digits) || 0, text: digits });
              }}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={4}
              error={error}
              testID={`${testID}-grams`}
            />
          ) : (
            <View style={styles.servingAmount} accessible accessibilityLiveRegion="polite">
              <Text variant="display.lg" testID={`${testID}-amount`}>
                {fraction(value.amount)}
              </Text>
              <Text variant="label.sm" color="textSecondary">
                {grams?.ok ? `${grams.grams} g` : ''}
              </Text>
            </View>
          )}
        </View>
        <StepButton
          icon={Plus}
          label="More"
          disabled={value.unit !== 'g' && value.amount >= FOOD_DB_LIMITS.servingAmountMax}
          onPress={() =>
            value.unit === 'g'
              ? stepGrams(1)
              : onChange({ ...value, amount: stepServing(value.amount, 1) })
          }
          testID={`${testID}-more`}
        />
      </View>

      {value.unit === 'g' ? (
        <View style={styles.presets}>
          {GRAM_PRESETS.map((g) => (
            <Chip
              key={g}
              label={`${g} g`}
              mode="single"
              selected={current?.amount === g}
              onPress={() => onChange({ unit: 'g', amount: g, text: String(g) })}
              testID={`${testID}-preset-${g}`}
            />
          ))}
        </View>
      ) : null}
      {value.unit !== 'g' && error ? (
        <Text variant="body.sm" color="danger" testID={`${testID}-error`}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled = false,
  testID,
}: {
  icon: typeof Minus;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[styles.step, disabled && styles.stepDisabled]}
      testID={testID}
    >
      <Icon icon={icon} size={24} color="textPrimary" />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[3] },
  units: { gap: space[2], paddingRight: space[4] },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  amount: { flex: 1 },
  servingAmount: { alignItems: 'center', justifyContent: 'center', minHeight: 72 },
  step: {
    width: touchTarget + 8,
    height: touchTarget + 8,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDisabled: { opacity: 0.4 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
