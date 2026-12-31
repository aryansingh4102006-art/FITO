/**
 * Create or edit a custom food from its label: values per 100 g and optional servings. The same
 * schema the server uses checks the values here first (ranges, macros within 100 g, calories in
 * line with the macros); the server checks them again before saving.
 */
import {
  customFoodRequestSchema,
  FOOD_DB_LIMITS,
  type CustomFood,
  type CustomFoodRequest,
} from '@fito/shared';
import { Check, Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { StackHeader } from '@/features/training/components/StackHeader';
import { describeError } from '@/lib/api/errors';
import { foodActions, useCustomFoods, type FoodActions } from '@/lib/nutrition/foods';
import { colors, radius, space } from '@/theme';
import { Button, Card, Icon, PressableScale, Text, TextField, useConfirm } from '@/ui';
import { FoodFrame } from '../components/FoodFrame';

const NUTRIENT_FIELDS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' },
  { key: 'proteinG', label: 'Protein', unit: 'g' },
  { key: 'carbsG', label: 'Carbohydrate', unit: 'g' },
  { key: 'fatG', label: 'Fat', unit: 'g' },
  { key: 'fiberG', label: 'Fibre', unit: 'g' },
] as const;
type NutrientKey = (typeof NUTRIENT_FIELDS)[number]['key'];

interface ServingDraft {
  key: number;
  label: string;
  grams: string;
}

interface Draft {
  name: string;
  brand: string;
  per100g: Record<NutrientKey, string>;
  servings: ServingDraft[];
}

const numberText = (n: number) => String(n);

function draftFrom(food: CustomFood | null, name?: string): Draft {
  return {
    name: food?.name ?? name ?? '',
    brand: food?.brand ?? '',
    per100g: {
      kcal: food ? numberText(food.per100g.kcal) : '',
      proteinG: food ? numberText(food.per100g.proteinG) : '',
      carbsG: food ? numberText(food.per100g.carbsG) : '',
      fatG: food ? numberText(food.per100g.fatG) : '',
      fiberG: food ? numberText(food.per100g.fiberG) : '',
    },
    servings: (food?.servings ?? []).map((s, i) => ({
      key: i,
      label: s.label,
      grams: numberText(s.grams),
    })),
  };
}

/** Decimal text as typed ("12,5" works too); NaN when not a number, so the schema rejects it. */
const parseDecimal = (text: string) => (text.trim() === '' ? NaN : Number(text.replace(',', '.')));

export function draftRequest(draft: Draft): unknown {
  return {
    name: draft.name,
    brand: draft.brand.trim() || null,
    per100g: Object.fromEntries(
      NUTRIENT_FIELDS.map((f) => [
        f.key,
        // An empty fibre field means the label does not list it.
        f.key === 'fiberG' && draft.per100g.fiberG.trim() === ''
          ? 0
          : parseDecimal(draft.per100g[f.key]),
      ]),
    ),
    servings: draft.servings.map((s) => ({ label: s.label, grams: parseDecimal(s.grams) })),
  };
}

type Errors = Record<string, string>;

function validate(draft: Draft): { body: CustomFoodRequest } | { errors: Errors } {
  const parsed = customFoodRequestSchema.safeParse(draftRequest(draft));
  if (parsed.success) return { body: parsed.data };
  const errors: Errors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join('.');
    const message =
      issue.code === 'invalid_type' || /NaN|number/i.test(issue.message)
        ? 'Enter a number.'
        : issue.message;
    if (!errors[key]) errors[key] = message;
  }
  return { errors };
}

export interface CustomFoodScreenProps {
  /** Edit an existing food; null creates one. */
  foodId: string | null;
  /** Pre-filled name, e.g. what was searched for. */
  initialName?: string;
  onBack: () => void;
  onSaved: (food: CustomFood) => void;
  onDeleted: () => void;
  actions?: FoodActions;
}

export function CustomFoodScreen({ foodId, ...rest }: CustomFoodScreenProps) {
  const custom = useCustomFoods(foodId !== null);
  if (foodId === null) return <CustomFoodForm food={null} {...rest} />;
  if (custom.state.status !== 'ready') {
    return (
      <FoodFrame testID="custom-food-loading">
        <StackHeader title="Edit food" onBack={rest.onBack} />
        <Text variant="body.md" color="textSecondary">
          {custom.state.status === 'error' ? custom.state.message : 'Loading your food…'}
        </Text>
      </FoodFrame>
    );
  }
  const food = custom.state.data.items.find((f) => f.id === foodId) ?? null;
  if (!food) {
    return (
      <FoodFrame testID="custom-food-missing">
        <StackHeader title="Edit food" onBack={rest.onBack} />
        <Text variant="body.md" color="textSecondary">
          This food is no longer available.
        </Text>
      </FoodFrame>
    );
  }
  return <CustomFoodForm key={food.id} food={food} {...rest} />;
}

function CustomFoodForm({
  food,
  initialName,
  onBack,
  onSaved,
  onDeleted,
  actions = foodActions,
}: Omit<CustomFoodScreenProps, 'foodId'> & { food: CustomFood | null }) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(food, initialName));
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(draft.servings.length);
  const { confirm, dialog } = useConfirm();

  const patch = (next: Partial<Draft>) => setDraft((d) => ({ ...d, ...next }));
  const setNutrient = (key: NutrientKey, text: string) =>
    setDraft((d) => ({ ...d, per100g: { ...d.per100g, [key]: text.replace(/[^0-9.,]/g, '') } }));
  const setServing = (key: number, next: Partial<ServingDraft>) =>
    setDraft((d) => ({
      ...d,
      servings: d.servings.map((s) => (s.key === key ? { ...s, ...next } : s)),
    }));

  const values = NUTRIENT_FIELDS.map((f) => parseDecimal(draft.per100g[f.key]));
  const [, p, c, fat] = values;
  const estimate =
    p !== undefined && c !== undefined && fat !== undefined && [p, c, fat].every(Number.isFinite)
      ? Math.round(4 * p + 4 * c + 9 * fat)
      : null;

  const save = async () => {
    const result = validate(draft);
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    setServerError(null);
    try {
      onSaved(await actions.saveCustomFood(food?.id ?? null, result.body));
    } catch (e) {
      setServerError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!food) return;
    void confirm({
      title: `Delete ${food.name}?`,
      message:
        'It is removed from your foods and favourites. Meals already logged keep their values.',
      confirmLabel: 'Delete',
      testID: 'custom-food-delete-dialog',
    }).then((confirmed) => {
      if (!confirmed) return;
      setSaving(true);
      actions
        .deleteCustomFood(food.id)
        .then(onDeleted)
        .catch((e: unknown) => {
          setSaving(false);
          Alert.alert("Couldn't delete", describeError(e));
        });
    });
  };

  return (
    <FoodFrame
      testID="custom-food"
      keyboard
      footer={
        <>
          {serverError ? (
            <Text variant="body.sm" color="danger" testID="custom-food-error">
              {serverError}
            </Text>
          ) : null}
          <Button
            label={food ? 'Save changes' : 'Create food'}
            leftIcon={Check}
            size="lg"
            loading={saving}
            onPress={() => void save()}
            testID="custom-food-save"
          />
        </>
      }
    >
      <StackHeader eyebrow="My foods" title={food ? 'Edit food' : 'New food'} onBack={onBack} />

      <TextField
        label="Name"
        value={draft.name}
        onChangeText={(name) => patch({ name })}
        placeholder="e.g. Homemade paneer"
        autoCapitalize="sentences"
        maxLength={80}
        error={errors.name}
        testID="custom-food-name"
      />
      <TextField
        label="Brand (optional)"
        value={draft.brand}
        onChangeText={(brand) => patch({ brand })}
        maxLength={FOOD_DB_LIMITS.brandMax}
        error={errors.brand}
        testID="custom-food-brand"
      />

      <Card>
        <View style={styles.gap}>
          <Text variant="heading.sm">Per 100 g</Text>
          <Text variant="body.sm" color="textSecondary">
            Copy these from the label&apos;s per-100 g column. Leave fibre empty if it is not
            listed.
          </Text>
          <View style={styles.grid}>
            {NUTRIENT_FIELDS.map((f) => (
              <View key={f.key} style={styles.cell}>
                <TextField
                  label={`${f.label} (${f.unit})`}
                  value={draft.per100g[f.key]}
                  onChangeText={(t) => setNutrient(f.key, t)}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  maxLength={6}
                  error={errors[`per100g.${f.key}`]}
                  testID={`custom-food-${f.key}`}
                />
              </View>
            ))}
          </View>
          {estimate !== null ? (
            <Text variant="body.sm" color="textMuted" testID="custom-food-estimate">
              From these macros, about {estimate} kcal per 100 g.
            </Text>
          ) : null}
        </View>
      </Card>

      <Card>
        <View style={styles.gap}>
          <Text variant="heading.sm">Servings (optional)</Text>
          <Text variant="body.sm" color="textSecondary">
            Add common portions, like “1 bowl” or “1 piece”, to log without weighing.
          </Text>
          {draft.servings.map((s, i) => (
            <View key={s.key} style={styles.servingRow}>
              <View style={styles.servingLabel}>
                <TextField
                  label="Serving"
                  value={s.label}
                  onChangeText={(label) => setServing(s.key, { label })}
                  placeholder="1 bowl"
                  maxLength={FOOD_DB_LIMITS.servingLabelMax}
                  error={errors[`servings.${i}.label`]}
                  testID={`custom-serving-${i}-label`}
                />
              </View>
              <View style={styles.servingGrams}>
                <TextField
                  label="Grams"
                  value={s.grams}
                  onChangeText={(grams) =>
                    setServing(s.key, { grams: grams.replace(/[^0-9.,]/g, '') })
                  }
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  maxLength={6}
                  error={errors[`servings.${i}.grams`]}
                  testID={`custom-serving-${i}-grams`}
                />
              </View>
              <PressableScale
                onPress={() =>
                  setDraft((d) => ({ ...d, servings: d.servings.filter((x) => x.key !== s.key) }))
                }
                accessibilityRole="button"
                accessibilityLabel={`Remove serving ${s.label || i + 1}`}
                hitSlop={8}
                style={styles.remove}
                testID={`custom-serving-${i}-remove`}
              >
                <Icon icon={X} size={18} color="textSecondary" />
              </PressableScale>
            </View>
          ))}
          {draft.servings.length < FOOD_DB_LIMITS.customServingsMax ? (
            <Button
              label="Add a serving"
              variant="ghost"
              leftIcon={Plus}
              onPress={() => {
                setDraft((d) => ({
                  ...d,
                  servings: [...d.servings, { key: nextKey, label: '', grams: '' }],
                }));
                setNextKey((k) => k + 1);
              }}
              testID="custom-serving-add"
            />
          ) : null}
        </View>
      </Card>

      {food ? (
        <Button
          label="Delete this food"
          variant="secondary"
          leftIcon={Trash2}
          disabled={saving}
          onPress={remove}
          testID="custom-food-delete"
        />
      ) : null}
      {dialog}
    </FoodFrame>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space[3] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  cell: { flexGrow: 1, flexBasis: '45%' },
  servingRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  servingLabel: { flex: 3 },
  servingGrams: { flex: 2 },
  remove: {
    marginTop: space[6] + space[2],
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
