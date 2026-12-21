/** The onboarding questions, one component per step. Each edits the shared draft. */
import {
  SESSION_MINUTES_OPTIONS,
  MEALS_PER_DAY,
  TRAINING_DAYS,
  type UnitSystem,
} from '@fito/shared';
import { Ban, HeartPulse, Lock, ShieldCheck, SlidersHorizontal } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import {
  Checkbox,
  ChoiceCard,
  Chip,
  Icon,
  SegmentedControl,
  Text,
  TextField,
  type IconComponent,
} from '@/ui';
import {
  LIMITATIONS_MAX,
  toggle,
  withUnits,
  type OnboardingDraft,
  type StepErrors,
} from '../draft';
import {
  ACTIVITY,
  ALLERGIES,
  DIETS,
  EQUIPMENT,
  EXPERIENCE,
  GOALS,
  INJURIES,
  SEX,
  type Option,
} from '../options';

export interface StepProps {
  draft: OnboardingDraft;
  errors: StepErrors;
  update: (change: Partial<OnboardingDraft> | ((d: OnboardingDraft) => OnboardingDraft)) => void;
}

/** A labelled group of controls with its validation message. */
function Group({
  label,
  hint,
  error,
  children,
  testID,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View style={styles.group} testID={testID}>
      <View style={styles.groupHeader}>
        <Text variant="label.md">{label}</Text>
        {hint ? (
          <Text variant="body.sm" color="textMuted">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
      {error ? (
        <Text
          variant="body.sm"
          color="danger"
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Choices<T>({
  options,
  value,
  onSelect,
  testID,
}: {
  options: Option<T>[];
  value: T | undefined;
  onSelect: (value: T) => void;
  testID: string;
}) {
  return (
    <View style={styles.cards} accessibilityRole="radiogroup">
      {options.map((option) => (
        <ChoiceCard
          key={String(option.value)}
          title={option.label}
          description={option.description}
          icon={option.icon}
          selected={value === option.value}
          onPress={() => onSelect(option.value)}
          testID={`${testID}-${String(option.value)}`}
        />
      ))}
    </View>
  );
}

function ChipRow<T>({
  options,
  isSelected,
  onPress,
  mode,
  testID,
}: {
  options: Option<T>[];
  isSelected: (value: T) => boolean;
  onPress: (value: T) => void;
  mode: 'single' | 'multiple';
  testID: string;
}) {
  return (
    <View style={styles.chips} accessibilityRole={mode === 'single' ? 'radiogroup' : undefined}>
      {options.map((option) => (
        <Chip
          key={String(option.value)}
          label={option.label}
          mode={mode}
          selected={isSelected(option.value)}
          onPress={() => onPress(option.value)}
          testID={`${testID}-${String(option.value)}`}
        />
      ))}
    </View>
  );
}

const range = (min: number, max: number) =>
  Array.from({ length: max - min + 1 }, (_, i) => min + i);

// ---------------------------------------------------------------------------------------------

function PrivacyPoint({ icon, title, body }: { icon: IconComponent; title: string; body: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.pointIcon}>
        <Icon icon={icon} size={18} color="primary" />
      </View>
      <View style={styles.pointText}>
        <Text variant="label.md">{title}</Text>
        <Text variant="body.md" color="textSecondary">
          {body}
        </Text>
      </View>
    </View>
  );
}

export function ConsentStep({ draft, errors, update }: StepProps) {
  return (
    <>
      <View style={styles.panel}>
        <PrivacyPoint
          icon={HeartPulse}
          title="What we ask"
          body="Your age, height, weight, goals, training, any injuries and how you eat."
        />
        <PrivacyPoint
          icon={SlidersHorizontal}
          title="Why"
          body="To calculate your calorie and macro targets now, and to tailor your training later."
        />
        <PrivacyPoint
          icon={Ban}
          title="What we never do"
          body="Sell your data, use it for advertising, or send it to an AI service without asking you first."
        />
        <PrivacyPoint
          icon={Lock}
          title="Your control"
          body="Your answers are tied to your account only, and you can change them at any time."
        />
      </View>
      <Checkbox
        checked={draft.healthConsent}
        onChange={(healthConsent) => update({ healthConsent })}
        label="I agree that FITO may use my body measurements, goals, training and diet answers to personalise my plan."
        error={errors.healthConsent}
        testID="consent-health"
      />
      <View style={styles.note}>
        <Icon icon={ShieldCheck} size={16} color="textMuted" />
        <Text variant="body.sm" color="textMuted" style={styles.noteText}>
          FITO is for people aged 16 and over. Targets are estimates for healthy adults, not medical
          advice.
        </Text>
      </View>
    </>
  );
}

export function AboutStep({ draft, errors, update }: StepProps) {
  return (
    <>
      <TextField
        label="What should we call you?"
        value={draft.displayName}
        onChangeText={(displayName) => update({ displayName })}
        error={errors.displayName}
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
        maxLength={40}
        returnKeyType="next"
        testID="about-name"
      />
      <TextField
        label="Age"
        value={draft.age}
        onChangeText={(age) => update({ age: age.replace(/\D/g, '') })}
        error={errors.age}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={3}
        testID="about-age"
      />
      <Group label="Sex" hint="Optional. Used only in the calorie formula." testID="about-sex">
        <ChipRow
          options={SEX}
          mode="single"
          isSelected={(value) => draft.sex === value}
          onPress={(sex) => update({ sex })}
          testID="about-sex"
        />
      </Group>
    </>
  );
}

const UNIT_OPTIONS: readonly { value: UnitSystem; label: string }[] = [
  { value: 'metric', label: 'kg · cm' },
  { value: 'imperial', label: 'lb · ft' },
];

export function BodyStep({ draft, errors, update }: StepProps) {
  const metric = draft.units === 'metric';
  const decimal = (text: string) => text.replace(/[^\d.,]/g, '');
  return (
    <>
      <Group label="Units" hint="You can change this later.">
        <SegmentedControl
          options={UNIT_OPTIONS}
          value={draft.units}
          onChange={(units) => update((d) => withUnits(d, units))}
          accessibilityLabel="Units"
          testID="body-units"
        />
      </Group>
      {metric ? (
        <TextField
          label="Height (cm)"
          value={draft.heightCm}
          onChangeText={(heightCm) => update({ heightCm: decimal(heightCm) })}
          error={errors.height}
          keyboardType="decimal-pad"
          maxLength={5}
          testID="body-height-cm"
        />
      ) : (
        <View style={styles.row}>
          <View style={styles.flex}>
            <TextField
              label="Height (ft)"
              value={draft.heightFt}
              onChangeText={(heightFt) => update({ heightFt: heightFt.replace(/\D/g, '') })}
              error={errors.height}
              keyboardType="number-pad"
              maxLength={1}
              testID="body-height-ft"
            />
          </View>
          <View style={styles.flex}>
            <TextField
              label="(in)"
              value={draft.heightIn}
              onChangeText={(heightIn) => update({ heightIn: decimal(heightIn) })}
              keyboardType="decimal-pad"
              maxLength={4}
              testID="body-height-in"
            />
          </View>
        </View>
      )}
      <TextField
        label={metric ? 'Weight (kg)' : 'Weight (lb)'}
        value={draft.weight}
        onChangeText={(weight) => update({ weight: decimal(weight) })}
        error={errors.weight}
        helper="Saved privately as your first progress entry."
        keyboardType="decimal-pad"
        maxLength={5}
        testID="body-weight"
      />
    </>
  );
}

export function GoalStep({ draft, errors, update }: StepProps) {
  return (
    <Group label="Pick your main goal" error={errors.goal}>
      <Choices
        options={GOALS}
        value={draft.goal}
        onSelect={(goal) => update({ goal })}
        testID="goal"
      />
    </Group>
  );
}

export function ExperienceStep({ draft, errors, update }: StepProps) {
  return (
    <Group label="Your training experience" error={errors.experience}>
      <Choices
        options={EXPERIENCE}
        value={draft.experience}
        onSelect={(experience) => update({ experience })}
        testID="experience"
      />
    </Group>
  );
}

export function TrainingStep({ draft, errors, update }: StepProps) {
  return (
    <>
      <Group label="Days per week" error={errors.trainingDaysPerWeek}>
        <ChipRow
          options={range(TRAINING_DAYS.min, TRAINING_DAYS.max).map((n) => ({
            value: n,
            label: String(n),
          }))}
          mode="single"
          isSelected={(n) => draft.trainingDaysPerWeek === n}
          onPress={(trainingDaysPerWeek) => update({ trainingDaysPerWeek })}
          testID="training-days"
        />
      </Group>
      <Group label="Session length" error={errors.sessionMinutes}>
        <ChipRow
          options={SESSION_MINUTES_OPTIONS.map((n) => ({ value: n as number, label: `${n} min` }))}
          mode="single"
          isSelected={(n) => draft.sessionMinutes === n}
          onPress={(sessionMinutes) => update({ sessionMinutes })}
          testID="training-minutes"
        />
      </Group>
      <Group label="Equipment you can use" hint="Choose all that apply." error={errors.equipment}>
        <ChipRow
          options={EQUIPMENT}
          mode="multiple"
          isSelected={(value) => draft.equipment.includes(value)}
          onPress={(value) => update((d) => ({ ...d, equipment: toggle(d.equipment, value) }))}
          testID="training-equipment"
        />
      </Group>
      <Group
        label="Your day overall"
        hint="Training plus everything else."
        error={errors.activityLevel}
      >
        <Choices
          options={ACTIVITY}
          value={draft.activityLevel}
          onSelect={(activityLevel) => update({ activityLevel })}
          testID="activity"
        />
      </Group>
    </>
  );
}

export function LimitationsStep({ draft, errors, update }: StepProps) {
  return (
    <>
      <Group label="Areas to go easy on" hint="Skip this if nothing applies.">
        <ChipRow
          options={INJURIES}
          mode="multiple"
          isSelected={(value) => draft.injuries.includes(value)}
          onPress={(value) => update((d) => ({ ...d, injuries: toggle(d.injuries, value) }))}
          testID="injury"
        />
      </Group>
      <TextField
        label="Anything else we should know? (optional)"
        value={draft.limitationsNote}
        onChangeText={(limitationsNote) => update({ limitationsNote })}
        error={errors.limitationsNote}
        helper={`${draft.limitationsNote.length}/${LIMITATIONS_MAX}`}
        maxLength={LIMITATIONS_MAX}
        multiline
        placeholder="e.g. recovering from a shoulder strain"
        testID="limitations-note"
      />
      <View style={styles.note}>
        <Icon icon={ShieldCheck} size={16} color="textMuted" />
        <Text variant="body.sm" color="textMuted" style={styles.noteText}>
          FITO is not medical advice. If something hurts, check with a doctor or physiotherapist.
        </Text>
      </View>
    </>
  );
}

export function NutritionStep({ draft, errors, update }: StepProps) {
  return (
    <>
      <Group label="How you eat" error={errors.diet}>
        <Choices
          options={DIETS}
          value={draft.diet}
          onSelect={(diet) => update({ diet })}
          testID="diet"
        />
      </Group>
      <Group label="Allergies" hint="Optional. Saved with your profile for meal planning.">
        <ChipRow
          options={ALLERGIES}
          mode="multiple"
          isSelected={(value) => draft.allergies.includes(value)}
          onPress={(value) => update((d) => ({ ...d, allergies: toggle(d.allergies, value) }))}
          testID="allergy"
        />
      </Group>
      <Group label="Meals per day" error={errors.mealsPerDay}>
        <ChipRow
          options={range(MEALS_PER_DAY.min, MEALS_PER_DAY.max).map((n) => ({
            value: n,
            label: String(n),
          }))}
          mode="single"
          isSelected={(n) => draft.mealsPerDay === n}
          onPress={(mealsPerDay) => update({ mealsPerDay })}
          testID="meals"
        />
      </Group>
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: space[3] },
  groupHeader: { gap: 2 },
  cards: { gap: space[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  row: { flexDirection: 'row', gap: space[3] },
  flex: { flex: 1 },
  panel: {
    gap: space[5],
    padding: space[5],
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  point: { flexDirection: 'row', gap: space[4] },
  pointIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointText: { flex: 1, gap: 2 },
  note: { flexDirection: 'row', gap: space[2], alignItems: 'flex-start' },
  noteText: { flex: 1 },
});
