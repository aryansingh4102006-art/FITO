import type { MeResponse } from '@fito/shared';
import { ArrowRight, Check, ChevronLeft, Sparkles, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  SlideInLeft,
  SlideInRight,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeError } from '@/lib/api/errors';
import { meStore } from '@/lib/account/me';
import { session } from '@/lib/auth/session';
import { colors, layout, motion, space } from '@/theme';
import { Button, Icon, PressableScale, StepProgress, Text, useKeyboardReveal } from '@/ui';
import {
  buildUpdate,
  deviceTimeZone,
  initialDraft,
  STEPS,
  validateStep,
  type OnboardingDraft,
  type Step,
  type StepErrors,
} from '../draft';
import { PlanReveal } from '../components/PlanReveal';
import {
  AboutStep,
  BodyStep,
  ConsentStep,
  ExperienceStep,
  GoalStep,
  LimitationsStep,
  NutritionStep,
  TrainingStep,
  type StepProps,
} from '../components/Steps';

interface StepCopy {
  label: string;
  title: string;
  subtitle: string;
  Component: ComponentType<StepProps>;
}

const COPY: Record<Step, StepCopy> = {
  consent: {
    label: 'Privacy',
    title: 'Your data, your rules',
    subtitle: 'Before we build your plan, here is exactly what FITO uses and why.',
    Component: ConsentStep,
  },
  about: {
    label: 'About you',
    title: "Let's get to know you",
    subtitle: 'A few basics so your plan fits you, not an average.',
    Component: AboutStep,
  },
  body: {
    label: 'Body',
    title: 'Your starting point',
    subtitle: 'Height and weight drive your calorie target. Be honest: only you see this.',
    Component: BodyStep,
  },
  goal: {
    label: 'Goal',
    title: 'What are you training for?',
    subtitle: 'This sets your calories and protein. You can change it any time.',
    Component: GoalStep,
  },
  experience: {
    label: 'Experience',
    title: 'Where are you at?',
    subtitle: 'So we pitch volume and progression at the right level.',
    Component: ExperienceStep,
  },
  training: {
    label: 'Training',
    title: 'Your training week',
    subtitle: 'How often, how long and with what.',
    Component: TrainingStep,
  },
  limitations: {
    label: 'Limitations',
    title: 'Anything to work around?',
    subtitle: 'Injuries or niggles we should respect when choosing exercises.',
    Component: LimitationsStep,
  },
  nutrition: {
    label: 'Nutrition',
    title: 'How do you eat?',
    subtitle: 'Your targets respect your diet, not the other way round.',
    Component: NutritionStep,
  },
};

export interface OnboardingScreenProps {
  /** Injected in tests; defaults to the device's zone. */
  timeZone?: string;
  /**
   * `onboarding`: the first-run flow, starting with consent. `edit`: change saved answers later
   * (prefilled, no consent step, since it is already on record).
   */
  mode?: 'onboarding' | 'edit';
  initial?: OnboardingDraft;
  /** Edit mode: called after saving (with the new profile) or when closed without saving. */
  onClose?: () => void;
}

export function OnboardingScreen({
  timeZone = deviceTimeZone(),
  mode = 'onboarding',
  initial,
  onClose,
}: OnboardingScreenProps) {
  const editing = mode === 'edit';
  const steps = editing ? STEPS.filter((s) => s !== 'consent') : STEPS;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  // Edit profile only: on Android, pad above the keyboard and keep the focused field in view.
  const kb = useKeyboardReveal(scroll, editing, 'padding');
  const [draft, setDraft] = useState<OnboardingDraft>(() => initial ?? initialDraft());
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [errors, setErrors] = useState<StepErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<MeResponse | null>(null);

  const step = steps[index] ?? steps[0] ?? 'consent';
  const copy = COPY[step];
  const last = index === steps.length - 1;

  const update: StepProps['update'] = useCallback((change) => {
    setDraft((d) => (typeof change === 'function' ? change(d) : { ...d, ...change }));
    setErrors({});
  }, []);

  const goTo = useCallback(
    (next: number) => {
      setDirection(next > index ? 1 : -1);
      setIndex(next);
      setErrors({});
      setSubmitError(null);
      scroll.current?.scrollTo({ y: 0, animated: false });
    },
    [index],
  );

  const back = useCallback(() => {
    if (index === 0 || submitting) return false;
    goTo(index - 1);
    return true;
  }, [goTo, index, submitting]);

  // Android back goes to the previous question rather than leaving the app.
  useEffect(() => {
    if (result) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back, result]);

  const submit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      // Shown first: the session is updated (and the app opens) when the user continues.
      setResult(await meStore.update(buildUpdate(draft, timeZone), { syncUser: false }));
    } catch (error) {
      setSubmitError(describeError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const next = () => {
    const found = validateStep(step, draft);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    if (last) void submit();
    else goTo(index + 1);
  };

  const entering = reduceMotion
    ? undefined
    : (direction === 1 ? SlideInRight : SlideInLeft).duration(motion.base);
  const exiting = reduceMotion ? undefined : FadeOut.duration(motion.fast);

  if (result) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + space[6] }]} testID="onboarding-done">
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(motion.slow)}
            style={styles.header}
          >
            <Text variant="label.sm" color="primary">
              {editing ? 'Plan updated' : 'Your plan'}
            </Text>
            <Text variant="display.lg" accessibilityRole="header">
              {editing
                ? 'Your new targets'
                : `You're all set, ${result.profile?.displayName ?? 'athlete'}`}
            </Text>
          </Animated.View>
          <PlanReveal me={result} />
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: insets.bottom + space[4] }]}>
          <Button
            label={editing ? 'Done' : 'Go to my dashboard'}
            size="lg"
            leftIcon={editing ? Check : Sparkles}
            onPress={() => {
              meStore.commit(result);
              onClose?.();
            }}
            testID="onboarding-finish"
          />
        </View>
      </View>
    );
  }

  const { Component } = copy;
  return (
    <KeyboardAvoidingView style={styles.root} behavior={kb.behavior} testID="onboarding-screen">
      <View style={[styles.top, { paddingTop: insets.top + space[3] }]}>
        <View style={styles.topRow}>
          {index > 0 ? (
            <PressableScale
              onPress={back}
              accessibilityLabel="Previous question"
              style={styles.backButton}
              testID="onboarding-back"
            >
              <Icon icon={ChevronLeft} size={24} color="textPrimary" />
            </PressableScale>
          ) : editing && onClose ? (
            <PressableScale
              onPress={onClose}
              accessibilityLabel="Close without saving"
              style={styles.backButton}
              testID="onboarding-close"
            >
              <Icon icon={X} size={24} color="textPrimary" />
            </PressableScale>
          ) : (
            <View style={styles.backButton} />
          )}
          <View style={styles.progress}>
            <StepProgress
              step={index}
              total={steps.length}
              label={copy.label}
              testID="onboarding-progress"
            />
          </View>
        </View>
      </View>

      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        {...kb.scrollProps}
      >
        <Animated.View
          key={step}
          entering={entering}
          exiting={exiting}
          style={styles.step}
          testID={`step-${step}`}
        >
          <View style={styles.header}>
            <Text variant="display.lg" accessibilityRole="header">
              {copy.title}
            </Text>
            <Text variant="body.lg" color="textSecondary">
              {copy.subtitle}
            </Text>
          </View>
          <Component draft={draft} errors={errors} update={update} />
        </Animated.View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space[4] }]}>
        {submitError ? (
          <Text
            variant="body.sm"
            color="danger"
            accessibilityRole="alert"
            testID="onboarding-error"
          >
            {submitError}
          </Text>
        ) : null}
        <Button
          label={last ? (editing ? 'Save and recalculate' : 'Build my plan') : 'Continue'}
          size="lg"
          leftIcon={last ? Sparkles : ArrowRight}
          loading={submitting}
          onPress={next}
          testID="onboarding-next"
        />
        {index === 0 && !editing ? (
          <Button
            label="Not now, sign out"
            variant="ghost"
            onPress={() => void session.signOut()}
            testID="onboarding-sign-out"
          />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { paddingHorizontal: layout.screenPaddingX, paddingBottom: space[3] },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space[4],
    paddingBottom: space[8],
    gap: space[6],
  },
  step: { gap: space[6] },
  header: { gap: space[2] },
  footer: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space[3],
    gap: space[2],
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
