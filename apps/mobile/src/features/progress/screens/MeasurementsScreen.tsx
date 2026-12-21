import {
  BODY_SITE_LABELS,
  BODY_SITES,
  type BodyMeasurement,
  type BodySite,
  type MeasurementHistory,
} from '@fito/shared';
import { ChevronRight, Plus, Ruler } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { progressApi } from '@/lib/progress/api';
import { progressCache, progressKeys } from '@/lib/progress/cache';
import { space } from '@/theme';
import { Button, Card, Chip, EmptyState, Icon, IconButton, LineChart, Screen, Text } from '@/ui';
import { StackHeader } from '@/features/training/components/StackHeader';
import { QueryBlock } from '../components/QueryBlock';
import {
  dayLabel,
  formatLength,
  formatMass,
  fullDayLabel,
  lengthFromCm,
  massFromKg,
  useBodyUnits,
  type BodyUnits,
} from '../format';
import { useBodyProgress, useMeasurementHistory } from '../hooks';

type Metric = 'weight' | 'bodyFat' | BodySite;

export interface MeasurementsScreenProps {
  onBack: () => void;
  onLog: () => void;
  onEdit: (entryId: string) => void;
}

/** "72.4 kg · Waist 80 cm · Arms 33 cm" */
export function summarize(entry: BodyMeasurement, units: BodyUnits): string {
  const parts: string[] = [];
  if (entry.weightKg !== null) parts.push(formatMass(entry.weightKg, units));
  if (entry.bodyFatPct !== null) parts.push(`${entry.bodyFatPct}% fat`);
  for (const site of BODY_SITES) {
    const v = entry.circumferencesCm[site];
    if (v !== null) parts.push(`${BODY_SITE_LABELS[site]} ${formatLength(v, units)}`);
  }
  return parts.join(' · ');
}

export function MeasurementsScreen({ onBack, onLog, onEdit }: MeasurementsScreenProps) {
  const units = useBodyUnits();
  const body = useBodyProgress();
  const history = useMeasurementHistory();
  const [metric, setMetric] = useState<Metric>('weight');
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const loadMore = async (page: MeasurementHistory) => {
    if (!page.nextCursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await progressApi.measurements(page.nextCursor);
      progressCache.put<MeasurementHistory>(progressKeys.measurements, {
        items: [...page.items, ...next.items],
        nextCursor: next.nextCursor,
      });
    } catch (error) {
      setMoreError(describeError(error));
    } finally {
      setLoadingMore(false);
    }
  };

  const metrics: { value: Metric; label: string }[] = [
    { value: 'weight', label: 'Weight' },
    { value: 'bodyFat', label: 'Body fat' },
    ...BODY_SITES.map((s) => ({ value: s, label: BODY_SITE_LABELS[s] })),
  ];

  return (
    <Screen testID="measurements-screen">
      <StackHeader
        eyebrow="Progress"
        title="Body history"
        onBack={onBack}
        trailing={
          <IconButton
            icon={Plus}
            label="Log weight or measurements"
            onPress={onLog}
            testID="measurements-log"
          />
        }
      />
      <View style={styles.chips}>
        {metrics.map((m) => (
          <Chip
            key={m.value}
            label={m.label}
            selected={metric === m.value}
            onPress={() => setMetric(m.value)}
            testID={`metric-${m.value}`}
          />
        ))}
      </View>
      <QueryBlock
        state={body.state}
        reload={body.reload}
        loadingLabel="Loading your trend…"
        testID="measure-body"
      >
        {(data) => {
          const raw =
            metric === 'weight'
              ? data.weight
              : metric === 'bodyFat'
                ? data.bodyFatPct
                : data.measurements[metric];
          const points = raw.map((p) => ({
            localDate: p.localDate,
            value:
              metric === 'weight'
                ? massFromKg(p.value, units)
                : metric === 'bodyFat'
                  ? p.value
                  : lengthFromCm(p.value, units),
          }));
          const unit = metric === 'weight' ? units.mass : metric === 'bodyFat' ? '%' : units.length;
          const label = metrics.find((m) => m.value === metric)?.label ?? '';
          return points.length === 0 ? (
            <Card testID="measure-none">
              <Text variant="body.md" color="textSecondary">
                No {label.toLowerCase()} entries yet. Log one to start this chart.
              </Text>
            </Card>
          ) : (
            <Card>
              <LineChart
                series={{ points, label }}
                formatValue={(v) => `${v}${unit === '%' ? '%' : ` ${unit}`}`}
                formatDate={dayLabel}
                accessibilityLabel={`${label} over time`}
                testID="measure-chart"
              />
            </Card>
          );
        }}
      </QueryBlock>

      <Text variant="heading.md" style={styles.heading} accessibilityRole="header">
        All entries
      </Text>
      <QueryBlock
        state={history.state}
        reload={history.reload}
        loadingLabel="Loading entries…"
        testID="history"
      >
        {(page) =>
          page.items.length === 0 ? (
            <EmptyState
              icon={Ruler}
              title="Nothing logged yet"
              message="Your weigh-ins and measurements will be listed here, newest first."
              action={<Button label="Log now" leftIcon={Plus} onPress={onLog} />}
            />
          ) : (
            <View style={styles.list}>
              {page.items.map((entry) => (
                <Card
                  key={entry.id}
                  onPress={() => onEdit(entry.id)}
                  accessibilityLabel={`${fullDayLabel(entry.localDate)}: ${summarize(entry, units)}. Edit`}
                  testID={`entry-${entry.id}`}
                >
                  <View style={styles.row}>
                    <View style={styles.flex}>
                      <Text variant="label.md">{fullDayLabel(entry.localDate)}</Text>
                      <Text variant="body.sm" color="textSecondary">
                        {summarize(entry, units)}
                      </Text>
                    </View>
                    <Icon icon={ChevronRight} size={18} color="textMuted" />
                  </View>
                </Card>
              ))}
              {moreError ? (
                <Text variant="body.sm" color="danger">
                  {moreError}
                </Text>
              ) : null}
              {page.nextCursor ? (
                <Button
                  label="Show older entries"
                  variant="secondary"
                  loading={loadingMore}
                  onPress={() => void loadMore(page)}
                  testID="history-more"
                />
              ) : null}
            </View>
          )
        }
      </QueryBlock>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  heading: { marginTop: space[3] },
  list: { gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  flex: { flex: 1, gap: 2 },
});
