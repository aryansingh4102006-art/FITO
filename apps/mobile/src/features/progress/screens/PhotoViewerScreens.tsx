import { PHOTO_POSE_LABELS, daysBetween, type DatedValue, type PhotoPose } from '@fito/shared';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { progressApi } from '@/lib/progress/api';
import { invalidatePhotos } from '@/lib/progress/cache';
import { photoImages } from '@/lib/progress/photo-images';
import { space } from '@/theme';
import { Button, Card, Screen, Text } from '@/ui';
import { StackHeader } from '@/features/training/components/StackHeader';
import { PhotoImage, PrivacyNote } from '../components/Photos';
import { formatMass, formatMassDelta, fullDayLabel, useBodyUnits } from '../format';
import { useBodyProgress } from '../hooks';

export interface PhotoRef {
  id: string;
  pose: PhotoPose;
  localDate: string;
}

export function PhotoViewerScreen({ photo, onBack }: { photo: PhotoRef; onBack: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const remove = () =>
    Alert.alert('Delete this photo?', 'It is permanently deleted from your timeline.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setDeleting(true);
          void progressApi
            .deletePhoto(photo.id)
            .then(() => {
              photoImages.forget(photo.id);
              invalidatePhotos();
              onBack();
            })
            .catch((e: unknown) => {
              setError(describeError(e));
              setDeleting(false);
            });
        },
      },
    ]);
  return (
    <Screen testID="photo-viewer">
      <StackHeader
        eyebrow={PHOTO_POSE_LABELS[photo.pose]}
        title={fullDayLabel(photo.localDate)}
        onBack={onBack}
      />
      <PhotoImage photo={photo} variant="full" style={styles.full} testID="photo-full" />
      {error ? (
        <Text variant="body.sm" color="danger">
          {error}
        </Text>
      ) : null}
      <Button
        label="Delete photo"
        variant="secondary"
        leftIcon={Trash2}
        loading={deleting}
        onPress={remove}
        testID="photo-delete"
      />
      <PrivacyNote />
    </Screen>
  );
}

/** The weight logged on, or closest before, a day (else the first one after it). */
export function weightNear(points: readonly DatedValue[], localDate: string): DatedValue | null {
  let best: DatedValue | null = null;
  for (const p of points) {
    if (p.localDate <= localDate) best = p;
    else return best ?? p;
  }
  return best;
}

export function PhotoCompareScreen({
  a,
  b,
  onBack,
}: {
  a: PhotoRef;
  b: PhotoRef;
  onBack: () => void;
}) {
  const units = useBodyUnits();
  const body = useBodyProgress();
  const weights = body.state.status === 'ready' ? body.state.data.weight : [];
  const wa = weightNear(weights, a.localDate);
  const wb = weightNear(weights, b.localDate);
  const days = Math.abs(daysBetween(a.localDate, b.localDate));
  return (
    <Screen testID="photo-compare">
      <StackHeader
        eyebrow="Compare"
        title={days === 0 ? 'Same day' : `${days} days apart`}
        onBack={onBack}
      />
      <View style={styles.pair}>
        {[a, b].map((p, i) => (
          <View key={p.id} style={styles.side}>
            <PhotoImage photo={p} variant="full" style={styles.half} testID={`compare-${i}`} />
            <Text variant="label.md">{fullDayLabel(p.localDate)}</Text>
            <Text variant="body.sm" color="textMuted">
              {PHOTO_POSE_LABELS[p.pose]}
              {(i === 0 ? wa : wb)
                ? ` · ${formatMass((i === 0 ? wa : wb)?.value ?? 0, units)}`
                : ''}
            </Text>
          </View>
        ))}
      </View>
      {wa && wb ? (
        <Card testID="compare-weight">
          <Text variant="label.sm" color="textMuted">
            Weight change
          </Text>
          <Text variant="heading.md">{formatMassDelta(wb.value - wa.value, units)}</Text>
          <Text variant="body.sm" color="textSecondary">
            From your weigh-ins nearest to each photo.
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  full: { width: '100%', aspectRatio: 4 / 5 },
  pair: { flexDirection: 'row', gap: space[3] },
  side: { flex: 1, gap: space[1] },
  half: { width: '100%', aspectRatio: 4 / 5 },
});
