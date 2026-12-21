/** One saved scan, compared with the saved scan before it, with delete. */
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Image, StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { bodyScanApi, type BodyScanApi } from '@/lib/progress/body-scan-api';
import { invalidateBodyScans } from '@/lib/progress/cache';
import { usePhotoImage } from '@/lib/progress/photo-images';
import { colors, radius, space } from '@/theme';
import { IconButton, Screen, Text } from '@/ui';
import { QueryBlock } from '@/features/progress/components/QueryBlock';
import { useBodyScan, useBodyScans } from '@/features/progress/hooks';
import { StackHeader } from '@/features/training/components/StackHeader';
import { BodyScanReport } from '../components/BodyScanReport';

export interface BodyScanDetailScreenProps {
  id: string;
  onBack: () => void;
  api?: BodyScanApi;
  confirm?: (onConfirm: () => void) => void;
}

const confirmWithAlert = (onConfirm: () => void) =>
  Alert.alert(
    'Delete this body scan?',
    'The AI result is deleted. Photos you kept stay in your photo timeline, where you can delete them separately.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onConfirm },
    ],
  );

export function BodyScanDetailScreen({
  id,
  onBack,
  api = bodyScanApi,
  confirm = confirmWithAlert,
}: BodyScanDetailScreenProps) {
  const scan = useBodyScan(id);
  const history = useBodyScans();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The saved scan just before this one, if it is in the first page of history.
  const list = history.state.status === 'ready' ? history.state.data.scans : [];
  const index = list.findIndex((s) => s.id === id);
  const previous = index >= 0 ? (list[index + 1] ?? null) : null;

  const remove = () =>
    confirm(() => {
      setDeleting(true);
      setError(null);
      api
        .remove(id)
        .then(() => {
          invalidateBodyScans();
          onBack();
        })
        .catch((e: unknown) => {
          setError(describeError(e));
          setDeleting(false);
        });
    });

  return (
    <Screen testID="body-scan-detail">
      <StackHeader
        eyebrow="Body scan"
        title="Scan result"
        onBack={onBack}
        trailing={
          <IconButton
            icon={Trash2}
            label="Delete this scan"
            onPress={remove}
            disabled={deleting}
            testID="body-scan-delete"
          />
        }
      />
      {error ? (
        <Text variant="body.sm" color="danger" testID="body-scan-delete-error">
          {error}
        </Text>
      ) : null}
      <QueryBlock
        state={scan.state}
        reload={scan.reload}
        loadingLabel="Loading this scan…"
        testID="body-scan-detail"
      >
        {(data) => (
          <View style={styles.stack}>
            {data.photoIds.length > 0 ? <KeptPhotos ids={data.photoIds} /> : null}
            <BodyScanReport scan={data} previous={previous} />
          </View>
        )}
      </QueryBlock>
    </Screen>
  );
}

/** Thumbnails of photos kept with the scan, through the authenticated, cached image loader. */
function KeptPhotos({ ids }: { ids: string[] }) {
  return (
    <View style={styles.photos}>
      {ids.map((photoId) => (
        <KeptPhoto key={photoId} id={photoId} />
      ))}
    </View>
  );
}

function KeptPhoto({ id }: { id: string }) {
  const { state } = usePhotoImage(id, 'thumb');
  return state.status === 'ready' ? (
    <Image
      source={{ uri: state.uri }}
      style={styles.photo}
      accessibilityLabel="Kept progress photo"
    />
  ) : (
    <View style={styles.photo} />
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
  photos: { flexDirection: 'row', gap: space[2] },
  photo: { flex: 1, aspectRatio: 0.75, borderRadius: radius.md, backgroundColor: colors.card },
});
