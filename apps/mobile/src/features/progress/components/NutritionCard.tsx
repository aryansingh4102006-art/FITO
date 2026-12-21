import { mondayOf, type NutritionTrend } from '@fito/shared';
import { Apple } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { TrendDays } from '@/lib/progress/api';
import { formatInteger } from '@/lib/format';
import { colors, dataColors, space } from '@/theme';
import { BarChart, Card, Chip, EmptyState, SegmentedControl, Text, type Bar } from '@/ui';
import { dayLabel } from '../format';

export type Macro = 'kcal' | 'proteinG' | 'carbsG' | 'fatG';

export const MACROS: readonly { value: Macro; label: string; unit: string; color: string }[] = [
  { value: 'kcal', label: 'Calories', unit: 'kcal', color: dataColors.kcal },
  { value: 'proteinG', label: 'Protein', unit: 'g', color: dataColors.protein },
  { value: 'carbsG', label: 'Carbs', unit: 'g', color: dataColors.carbs },
  { value: 'fatG', label: 'Fat', unit: 'g', color: dataColors.fat },
];

const RANGES: readonly { value: `${TrendDays}`; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
];

const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const weekdayOf = (localDate: string) => {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number];
  return WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
};

/**
 * Bars for the trend: one per day for 7 and 30 days; for 90 days, the weekly average of the
 * days that were logged (90 daily bars would be too thin to read or tap).
 */
export function nutritionBars(trend: NutritionTrend, macro: Macro): Bar[] {
  if (trend.days.length <= 31)
    return trend.days.map((d) => ({
      key: d.localDate,
      label: trend.days.length <= 7 ? weekdayOf(d.localDate) : String(Number(d.localDate.slice(8))),
      title: d.entries > 0 ? dayLabel(d.localDate) : `${dayLabel(d.localDate)} · nothing logged`,
      value: d[macro],
    }));
  const weeks = new Map<string, { sum: number; n: number }>();
  for (const d of trend.days) {
    const key = mondayOf(d.localDate);
    const w = weeks.get(key) ?? { sum: 0, n: 0 };
    if (d.entries > 0) {
      w.sum += d[macro];
      w.n += 1;
    }
    weeks.set(key, w);
  }
  return [...weeks.entries()].map(([start, w]) => ({
    key: start,
    label: `${Number(start.slice(8))}/${Number(start.slice(5, 7))}`,
    title:
      w.n > 0
        ? `Week of ${dayLabel(start)} · daily average of ${w.n} logged ${w.n === 1 ? 'day' : 'days'}`
        : `Week of ${dayLabel(start)} · nothing logged`,
    value: w.n > 0 ? Math.round(w.sum / w.n) : 0,
  }));
}

export function NutritionCard({
  trend,
  days,
  onChangeDays,
  onOpenNutrition,
}: {
  trend: NutritionTrend | null;
  days: TrendDays;
  onChangeDays: (days: TrendDays) => void;
  onOpenNutrition: () => void;
}) {
  const [macro, setMacro] = useState<Macro>('kcal');
  const meta = MACROS.find((m) => m.value === macro) ?? MACROS[0];
  const ranges = (
    <SegmentedControl
      options={RANGES}
      value={`${days}`}
      onChange={(v) => onChangeDays(Number(v) as TrendDays)}
      accessibilityLabel="Nutrition period"
      testID="nutrition-range"
    />
  );
  if (!trend)
    return (
      <Card testID="nutrition-loading">
        {ranges}
        <View
          style={styles.loading}
          accessibilityRole="progressbar"
          accessibilityLabel="Loading your nutrition"
        >
          <ActivityIndicator color={colors.primary} />
          <Text variant="body.md" color="textSecondary">
            Loading your nutrition…
          </Text>
        </View>
      </Card>
    );
  if (trend.adherence.loggedDays === 0)
    return (
      <Card testID="nutrition-card">
        {ranges}
        <EmptyState
          icon={Apple}
          title="Nothing logged in this period"
          message="Scan your meals in Nutrition and your calories and macros chart here."
          testID="nutrition-empty"
          action={<Chip label="Open Nutrition" selected={false} onPress={onOpenNutrition} />}
        />
      </Card>
    );

  const target =
    trend.days.at(-1)?.target ?? [...trend.days].reverse().find((d) => d.target)?.target ?? null;
  const fmt = (v: number) => `${formatInteger(v)} ${meta?.unit ?? ''}`;
  const a = trend.adherence;
  return (
    <Card testID="nutrition-card">
      {ranges}
      <View style={styles.chips}>
        {MACROS.map((m) => (
          <Chip
            key={m.value}
            label={m.label}
            selected={macro === m.value}
            onPress={() => setMacro(m.value)}
            testID={`nutrition-macro-${m.value}`}
          />
        ))}
      </View>
      <BarChart
        bars={nutritionBars(trend, macro)}
        color={meta?.color}
        target={
          target ? { value: target[macro], label: `Target ${fmt(target[macro])}` } : undefined
        }
        formatValue={fmt}
        accessibilityLabel={`${meta?.label} per day`}
        testID="nutrition-chart"
      />
      <View style={styles.averages} testID="nutrition-averages">
        {MACROS.map((m) => (
          <View
            key={m.value}
            style={styles.average}
            accessible
            accessibilityLabel={`Average ${m.label}: ${formatInteger(trend.averages?.[m.value] ?? 0)} ${m.unit}`}
          >
            <View style={[styles.swatch, { backgroundColor: m.color }]} />
            <Text variant="label.sm" color="textMuted">
              {m.label}
            </Text>
            <Text variant="numeric.md">{formatInteger(trend.averages?.[m.value] ?? 0)}</Text>
            <Text variant="body.sm" color="textMuted">
              {target ? `of ${formatInteger(target[m.value])}` : m.unit}
            </Text>
          </View>
        ))}
      </View>
      <Text
        variant="body.sm"
        color="textSecondary"
        style={styles.adherence}
        testID="nutrition-adherence"
      >
        {a.daysWithTarget > 0
          ? `Calories on target on ${a.kcalOnTargetDays} of ${a.daysWithTarget} logged days · protein goal hit on ${a.proteinHitDays}.`
          : `${a.loggedDays} ${a.loggedDays === 1 ? 'day' : 'days'} logged. Averages are per logged day.`}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginVertical: space[4] },
  averages: {
    flexDirection: 'row',
    marginTop: space[4],
    paddingTop: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  average: { flex: 1, gap: 2 },
  swatch: { width: 14, height: 3, borderRadius: 2, marginBottom: 2 },
  adherence: { marginTop: space[3] },
  loading: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: space[5] },
});
