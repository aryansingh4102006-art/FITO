import { PLAN_TEMPLATES, type PlanSplit, type WorkoutPlan } from '@fito/shared';
import { useFocusEffect } from 'expo-router';
import { CheckCircle2, ChevronRight, LayoutGrid, PencilRuler } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { trainingApi } from '@/lib/training/api';
import { keys, trainingCache, useQuery } from '@/lib/training/cache';
import { colors, radius, space } from '@/theme';
import { Badge, Button, Card, Icon, Screen, SectionHeader, Text } from '@/ui';
import { ErrorCard, LoadingCard } from '../components/QueryStates';
import { StackHeader } from '../components/StackHeader';
import { splitLabel } from '../plan-draft';

export interface PlansScreenProps {
  onBack: () => void;
  onOpenPlan: (planId: string) => void;
  onNewPlan: (split: PlanSplit) => void;
}

const TEMPLATE_ORDER = ['ppl', 'upper_lower', 'bro_split', 'full_body'] as const;

export function PlansScreen({ onBack, onOpenPlan, onNewPlan }: PlansScreenProps) {
  const plans = useQuery(keys.plans, () => trainingApi.listPlans());
  const [activating, setActivating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { reload } = plans;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const activate = async (plan: WorkoutPlan) => {
    setActivating(plan.id);
    setError(null);
    try {
      await trainingApi.activatePlan(plan.id);
      await Promise.all([reload(), trainingCache.load(keys.summary, () => trainingApi.summary())]);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setActivating(null);
    }
  };

  return (
    <Screen testID="plans-screen">
      <StackHeader eyebrow="Training" title="Workout plans" onBack={onBack} />

      <SectionHeader title="Your plans" />
      {plans.state.status === 'loading' || plans.state.status === 'idle' ? (
        <LoadingCard label="Loading your plans…" />
      ) : null}
      {plans.state.status === 'error' ? (
        <ErrorCard
          message={plans.state.message}
          offline={plans.state.offline}
          onRetry={() => void reload()}
          testID="plans-error"
        />
      ) : null}
      {error ? (
        <Text variant="body.sm" color="danger" testID="plans-action-error">
          {error}
        </Text>
      ) : null}
      {plans.state.status === 'ready' && plans.state.data.plans.length === 0 ? (
        <Card testID="plans-empty">
          <Text variant="body.md" color="textSecondary">
            No plans yet. Start from a template below and change anything you like.
          </Text>
        </Card>
      ) : null}
      {plans.state.status === 'ready'
        ? plans.state.data.plans.map((plan) => (
            <Card
              key={plan.id}
              variant={plan.isActive ? 'accent' : 'default'}
              onPress={() => onOpenPlan(plan.id)}
              testID={`plan-${plan.id}`}
              accessibilityLabel={`${plan.name}${plan.isActive ? ', active plan' : ''}`}
            >
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text variant="heading.sm" numberOfLines={1}>
                    {plan.name}
                  </Text>
                  <Text variant="body.sm" color="textSecondary">
                    {splitLabel(plan.split)} · {plan.days.length}{' '}
                    {plan.days.length === 1 ? 'day' : 'days'}
                  </Text>
                </View>
                {plan.isActive ? <Badge tone="primary" icon={CheckCircle2} label="Active" /> : null}
                <Icon icon={ChevronRight} size={20} color="textMuted" />
              </View>
              <Text variant="body.sm" color="textMuted" numberOfLines={1} style={styles.days}>
                {plan.days.map((d) => d.name).join(' · ')}
              </Text>
              {!plan.isActive ? (
                <View style={styles.top}>
                  <Button
                    label="Make active"
                    variant="secondary"
                    loading={activating === plan.id}
                    onPress={() => void activate(plan)}
                    testID={`plan-activate-${plan.id}`}
                  />
                </View>
              ) : null}
            </Card>
          ))
        : null}

      <SectionHeader title="Start a new plan" />
      {TEMPLATE_ORDER.map((split) => (
        <TemplateCard
          key={split}
          title={PLAN_TEMPLATES[split].name}
          description={PLAN_TEMPLATES[split].description}
          meta={`${PLAN_TEMPLATES[split].days.length} days · ${PLAN_TEMPLATES[split].days.map((d) => d.name).join(', ')}`}
          icon={LayoutGrid}
          onPress={() => onNewPlan(split)}
          testID={`template-${split}`}
        />
      ))}
      <TemplateCard
        title="Custom plan"
        description="Start blank: name your days and pick every exercise yourself."
        meta="1 to 7 days"
        icon={PencilRuler}
        onPress={() => onNewPlan('custom')}
        testID="template-custom"
      />
    </Screen>
  );
}

function TemplateCard({
  title,
  description,
  meta,
  icon,
  onPress,
  testID,
}: {
  title: string;
  description: string;
  meta: string;
  icon: typeof LayoutGrid;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Card onPress={onPress} testID={testID} accessibilityLabel={`${title}. ${description}`}>
      <View style={styles.row}>
        <View style={styles.tile}>
          <Icon icon={icon} size={20} color="primary" />
        </View>
        <View style={styles.flex}>
          <Text variant="heading.sm">{title}</Text>
          <Text variant="body.sm" color="textSecondary">
            {description}
          </Text>
          <Text variant="label.sm" color="textMuted" numberOfLines={1}>
            {meta}
          </Text>
        </View>
        <Icon icon={ChevronRight} size={20} color="textMuted" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  flex: { flex: 1, gap: 2 },
  days: { marginTop: space[2] },
  top: { marginTop: space[3] },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
