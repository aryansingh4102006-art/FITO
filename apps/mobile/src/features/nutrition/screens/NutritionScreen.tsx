/**
 * The food diary: one day at a time, with its totals against the user's targets, each meal's
 * entries, and the AI food scanner one tap away.
 */
import { addLocalDays, MEALS, type FoodLogEntry, type Meal } from '@fito/shared';
import { useFocusEffect } from 'expo-router';
import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  UtensilsCrossed,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { ScanFoodButton } from '@/features/scan';
import { meStore, useMe } from '@/lib/account/me';
import { describeError } from '@/lib/api/errors';
import { useSession } from '@/lib/auth/useSession';
import { formatShortLocalDate } from '@/lib/dates';
import { diaryStore, useFoodDay } from '@/lib/nutrition/diary';
import { foodActions } from '@/lib/nutrition/foods';
import { diaryToday } from '@/lib/nutrition/today';
import { colors, motion, radius, space } from '@/theme';
import {
  Button,
  Card,
  EmptyState,
  Icon,
  PressableScale,
  Screen,
  ScreenHeader,
  Text,
  useConfirm,
} from '@/ui';
import { DaySummaryCard } from '../components/DaySummaryCard';
import { MealSection } from '../components/MealSection';

export interface NutritionScreenProps {
  onScanFood: () => void;
  /** Search the food database and log to this day (and meal, from a meal's add button). */
  onAddFood?: (date: string, meal?: Meal) => void;
  onEditEntry?: (entry: FoodLogEntry) => void;
  now?: () => Date;
}

export function NutritionScreen({
  onScanFood,
  onAddFood,
  onEditEntry,
  now = () => new Date(),
}: NutritionScreenProps) {
  const session = useSession();
  if (session.status !== 'signedIn') return <NutritionIntro />;
  return (
    <Diary onScanFood={onScanFood} onAddFood={onAddFood} onEditEntry={onEditEntry} now={now} />
  );
}

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addLocalDays(today, -1)) return 'Yesterday';
  return formatShortLocalDate(date);
}

function Diary({
  onScanFood,
  onAddFood,
  onEditEntry,
  now,
}: Pick<NutritionScreenProps, 'onScanFood' | 'onAddFood' | 'onEditEntry'> & { now: () => Date }) {
  const me = useMe();
  const reduceMotion = useReducedMotion();
  const timeZone = me.status === 'ready' ? me.me.profile?.timeZone : null;
  const today = diaryToday(timeZone, now());
  const [date, setDate] = useState(today);
  const day = useFoodDay(date);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const targets = me.status === 'ready' ? me.me.targets : null;
  const enter = (i: number) =>
    reduceMotion ? undefined : FadeInDown.duration(motion.slow).delay(50 * i);

  useEffect(() => {
    if (me.status === 'idle') void meStore.load();
  }, [me.status]);

  // Refresh whenever the tab is shown (e.g. after saving a scan) and when the day changes.
  useFocusEffect(
    useCallback(() => {
      void diaryStore.load(date);
    }, [date]),
  );

  const remove = (entry: FoodLogEntry) => {
    void confirm({
      title: `Delete ${entry.name}?`,
      message: 'It will be removed from this day.',
      confirmLabel: 'Delete',
      testID: 'nutrition-delete-dialog',
    }).then((confirmed) => {
      if (!confirmed) return;
      setDeletingId(entry.id);
      diaryStore
        .deleteEntry(entry.id)
        .then(foodActions.diaryChanged)
        .catch((error: unknown) => Alert.alert("Couldn't delete", describeError(error)))
        .finally(() => setDeletingId(null));
    });
  };

  return (
    <Screen testID="nutrition-screen">
      <ScreenHeader eyebrow="Food diary" title="Nutrition" />

      <View style={styles.dayNav} testID="day-nav">
        <DayArrow
          icon={ChevronLeft}
          label="Previous day"
          onPress={() => setDate((d) => addLocalDays(d, -1))}
          testID="day-prev"
        />
        <Text variant="heading.md" testID="day-label">
          {dayLabel(date, today)}
        </Text>
        <DayArrow
          icon={ChevronRight}
          label="Next day"
          disabled={date >= today}
          onPress={() => setDate((d) => (d < today ? addLocalDays(d, 1) : d))}
          testID="day-next"
        />
      </View>

      <Animated.View entering={enter(0)}>
        <ScanFoodButton
          onPress={onScanFood}
          eyebrow="AI SCAN"
          title="Scan your food"
          testID="nutrition-scan"
        />
      </Animated.View>

      {onAddFood ? (
        <Animated.View entering={enter(0)}>
          <Button
            label="Search foods"
            variant="secondary"
            leftIcon={Search}
            onPress={() => onAddFood(date)}
            accessibilityHint="Find a food by name and add it to a meal"
            testID="nutrition-add-food"
          />
        </Animated.View>
      ) : null}

      {day.status === 'ready' ? (
        <>
          <Animated.View entering={enter(1)}>
            <DaySummaryCard totals={day.day.totals} targets={targets} />
          </Animated.View>
          {MEALS.map((meal, i) => (
            <Animated.View key={meal} entering={enter(2 + i)}>
              <MealSection
                meal={meal}
                entries={day.day.meals[meal]}
                onDelete={remove}
                deletingId={deletingId}
                onAdd={onAddFood ? () => onAddFood(date, meal) : undefined}
                onEdit={onEditEntry}
              />
            </Animated.View>
          ))}
        </>
      ) : day.status === 'error' ? (
        <Card testID="diary-error">
          <View style={styles.errorBody}>
            <Text variant="body.md" color="textSecondary">
              {day.message}
            </Text>
            <Button
              label="Try again"
              variant="secondary"
              leftIcon={RefreshCw}
              onPress={() => void diaryStore.load(date)}
              testID="diary-retry"
            />
          </View>
        </Card>
      ) : (
        <Card testID="diary-loading">
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text variant="body.md" color="textSecondary">
              Loading your diary…
            </Text>
          </View>
        </Card>
      )}

      <TargetsNote />
      {dialog}
    </Screen>
  );
}

function DayArrow({
  icon,
  label,
  onPress,
  disabled = false,
  testID,
}: {
  icon: typeof ChevronLeft;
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
      style={[styles.arrow, disabled && styles.arrowDisabled]}
      testID={testID}
    >
      <Icon icon={icon} size={20} color={disabled ? 'textMuted' : 'textPrimary'} />
    </PressableScale>
  );
}

function TargetsNote() {
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.icon}>
          <Icon icon={Calculator} size={20} color="primary" />
        </View>
        <View style={styles.text}>
          <Text variant="heading.sm">How your targets are set</Text>
          <Text variant="body.md" color="textSecondary">
            FITO estimates your maintenance calories with the Mifflin–St Jeor equation and your
            activity level, adjusts them for your goal, and sets protein by body weight. Targets
            never drop below a safe minimum.
          </Text>
        </View>
      </View>
    </Card>
  );
}

/** Before sign-in (development preview): what the diary does. */
function NutritionIntro() {
  return (
    <Screen testID="nutrition-screen">
      <ScreenHeader eyebrow="Food diary" title="Nutrition" />
      <EmptyState
        icon={UtensilsCrossed}
        title="Your food diary starts here"
        message="Sign in to scan meals with AI and track every macro against your daily targets."
      />
      <TargetsNote />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDisabled: { opacity: 0.4 },
  errorBody: { gap: space[3] },
  loading: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  row: { flexDirection: 'row', gap: space[4] },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: space[2] },
});
