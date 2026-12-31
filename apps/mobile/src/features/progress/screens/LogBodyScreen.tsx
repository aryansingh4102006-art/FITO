/**
 * Log (or edit) a day's weight, body fat and tape measurements, in the user's units. Values are
 * checked with the server's own schema before sending; saving a day that already has an entry
 * adds to it. A new latest weight also refreshes the profile and today's nutrition targets.
 */
import {
  BODY_SITE_LABELS,
  BODY_SITES,
  MEASUREMENT_LIMITS,
  addLocalDays,
  type BodyMeasurement,
  type MeasurementHistory,
} from '@fito/shared';
import { ChevronLeft, ChevronRight, Save, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { meStore } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { toLocalDate } from '@/lib/dates';
import { progressApi } from '@/lib/progress/api';
import { invalidateBodyData, progressCache, progressKeys } from '@/lib/progress/cache';
import { space } from '@/theme';
import { Button, Card, EmptyState, IconButton, Screen, Text, TextField } from '@/ui';
import { StackHeader } from '@/features/training/components/StackHeader';
import {
  EMPTY_FORM,
  buildLogRequest,
  buildReplaceRequest,
  formFromEntry,
  type BodyForm,
  type FormErrors,
} from '../body-form';
import { fullDayLabel, useBodyUnits } from '../format';

export interface LogBodyScreenProps {
  /** Edit this entry (from the measurement history) instead of logging a new day. */
  entryId?: string;
  onClose: () => void;
  /** Injectable for tests. */
  today?: string;
}

function findEntry(id: string): BodyMeasurement | null {
  const state = progressCache.get<MeasurementHistory>(progressKeys.measurements);
  return state.status === 'ready' ? (state.data.items.find((e) => e.id === id) ?? null) : null;
}

export function LogBodyScreen({
  entryId,
  onClose,
  today = toLocalDate(new Date()),
}: LogBodyScreenProps) {
  const units = useBodyUnits();
  const [entry] = useState(() => (entryId ? findEntry(entryId) : null));
  const [form, setForm] = useState<BodyForm>(() =>
    entry ? formFromEntry(entry, units) : EMPTY_FORM,
  );
  const [localDate, setLocalDate] = useState(entry?.localDate ?? today);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);

  if (entryId && !entry)
    return (
      <Screen testID="log-body">
        <StackHeader title="Edit entry" onBack={onClose} backLabel="Close" />
        <EmptyState
          icon={X}
          title="Entry not found"
          message="It may have been deleted. Go back and pick it again."
        />
      </Screen>
    );

  const earliest = addLocalDays(today, -MEASUREMENT_LIMITS.backfillDays);
  const update = (patch: Partial<BodyForm>) => setForm((f) => ({ ...f, ...patch }));
  const refreshAfterWrite = () => {
    invalidateBodyData();
    progressCache.invalidate('nutrition:'); // today's targets follow the latest weight
    void meStore.load();
  };

  const save = async () => {
    const result = entry
      ? buildReplaceRequest(form, units)
      : buildLogRequest(form, localDate, units);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (entry) await progressApi.replaceMeasurement(entry.id, result.request);
      else await progressApi.logMeasurement({ ...result.request, localDate });
      refreshAfterWrite();
      onClose();
    } catch (error) {
      setErrors({
        form:
          error instanceof ApiClientError && error.isConnectivity
            ? "You're offline, so nothing was saved. Try again when you're connected."
            : describeError(error),
      });
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!entry) return;
    Alert.alert(
      'Delete this entry?',
      `Everything logged for ${fullDayLabel(entry.localDate)} is removed.`,
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void progressApi
              .deleteMeasurement(entry.id)
              .then(() => {
                refreshAfterWrite();
                onClose();
              })
              .catch((error: unknown) => setErrors({ form: describeError(error) }));
          },
        },
      ],
    );
  };

  return (
    <Screen testID="log-body" keyboard>
      <StackHeader
        eyebrow={entry ? 'Edit entry' : 'Log progress'}
        title={entry ? fullDayLabel(entry.localDate) : 'Weight & measurements'}
        onBack={onClose}
        backLabel="Close"
        trailing={
          entry ? (
            <IconButton icon={Trash2} label="Delete entry" onPress={remove} testID="log-delete" />
          ) : undefined
        }
      />

      {!entry ? (
        <Card>
          <View style={styles.dateRow}>
            <IconButton
              icon={ChevronLeft}
              label="Previous day"
              onPress={() => setLocalDate((d) => (d > earliest ? addLocalDays(d, -1) : d))}
              testID="log-prev-day"
            />
            <View style={styles.dateText}>
              <Text variant="label.sm" color="textMuted">
                Day
              </Text>
              <Text variant="heading.sm" testID="log-date">
                {localDate === today
                  ? 'Today'
                  : localDate === addLocalDays(today, -1)
                    ? 'Yesterday'
                    : fullDayLabel(localDate)}
              </Text>
            </View>
            <IconButton
              icon={ChevronRight}
              label="Next day"
              onPress={() => setLocalDate((d) => (d < today ? addLocalDays(d, 1) : d))}
              testID="log-next-day"
            />
          </View>
        </Card>
      ) : null}

      <Card>
        <View style={styles.fields}>
          <TextField
            label={`Weight (${units.mass})`}
            value={form.weight}
            onChangeText={(weight) => update({ weight })}
            keyboardType="decimal-pad"
            placeholder={units.mass === 'kg' ? 'e.g. 72.4' : 'e.g. 159.6'}
            error={errors.weight}
            testID="field-weight"
          />
          <TextField
            label="Body fat (%)"
            value={form.bodyFat}
            onChangeText={(bodyFat) => update({ bodyFat })}
            keyboardType="decimal-pad"
            helper="Optional, from a smart scale or calipers."
            error={errors.bodyFat}
            testID="field-bodyfat"
          />
        </View>
      </Card>

      <Text variant="heading.sm" style={styles.heading}>
        Measurements ({units.length})
      </Text>
      <Text variant="body.sm" color="textSecondary">
        Measure at the widest point, relaxed, at the same time of day. Arms, thighs and calves: your
        usual side.
      </Text>
      <Card>
        <View style={styles.grid}>
          {BODY_SITES.map((site) => (
            <View key={site} style={styles.half}>
              <TextField
                label={BODY_SITE_LABELS[site]}
                value={form.sites[site]}
                onChangeText={(text) => update({ sites: { ...form.sites, [site]: text } })}
                keyboardType="decimal-pad"
                error={errors[site]}
                testID={`field-${site}`}
              />
            </View>
          ))}
        </View>
      </Card>

      {errors.form ? (
        <Text variant="body.md" color="danger" testID="log-error" accessibilityLiveRegion="polite">
          {errors.form}
        </Text>
      ) : null}
      <Button
        label={entry ? 'Save changes' : 'Save'}
        size="lg"
        leftIcon={Save}
        loading={saving}
        onPress={() => void save()}
        testID="log-save"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  dateText: { flex: 1, alignItems: 'center', gap: 2 },
  fields: { gap: space[4] },
  heading: { marginTop: space[3] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space[4], columnGap: space[3] },
  half: { width: '47%' },
});
