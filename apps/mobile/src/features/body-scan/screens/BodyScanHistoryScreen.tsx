/** Saved body scans, newest first, with paging. Only the user's own, from the API. */
import type { BodyScan } from '@fito/shared';
import { Plus, ScanFace } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { bodyScanApi, type BodyScanApi } from '@/lib/progress/body-scan-api';
import { space } from '@/theme';
import { Button, EmptyState, IconButton, Screen, Text } from '@/ui';
import { QueryBlock } from '@/features/progress/components/QueryBlock';
import { useBodyScans } from '@/features/progress/hooks';
import { StackHeader } from '@/features/training/components/StackHeader';
import { BodyScanCard } from '../components/BodyScanCard';

export interface BodyScanHistoryScreenProps {
  onBack: () => void;
  onOpenScan: (scan: BodyScan) => void;
  onNewScan: () => void;
  api?: BodyScanApi;
}

export function BodyScanHistoryScreen({
  onBack,
  onOpenScan,
  onNewScan,
  api = bodyScanApi,
}: BodyScanHistoryScreenProps) {
  const scans = useBodyScans();
  const [more, setMore] = useState<{ scans: BodyScan[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const loadMore = async (cursor: string) => {
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.list(cursor);
      setMore((m) => ({ scans: [...(m?.scans ?? []), ...page.scans], cursor: page.nextCursor }));
    } catch (error) {
      setMoreError(describeError(error));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Screen testID="body-scan-history">
      <StackHeader
        eyebrow="Progress"
        title="Body scans"
        onBack={onBack}
        trailing={
          <IconButton
            icon={Plus}
            label="New body scan"
            onPress={onNewScan}
            testID="body-history-new"
          />
        }
      />
      <QueryBlock
        state={scans.state}
        reload={scans.reload}
        loadingLabel="Loading your body scans…"
        testID="body-history"
      >
        {(data) => {
          if (data.scans.length === 0)
            return (
              <EmptyState
                icon={ScanFace}
                title="No body scans yet"
                message="Saved scans appear here, newest first, so you can compare them over time."
                testID="body-history-empty"
                action={<Button label="New body scan" onPress={onNewScan} />}
              />
            );
          const all = [...data.scans, ...(more?.scans ?? [])];
          const cursor = more ? more.cursor : data.nextCursor;
          return (
            <View style={styles.list}>
              <Text variant="body.sm" color="textMuted">
                AI observations, kept separate from the measurements you log yourself.
              </Text>
              {all.map((s) => (
                <BodyScanCard key={s.id} scan={s} onPress={() => onOpenScan(s)} />
              ))}
              {moreError ? (
                <Text variant="body.sm" color="danger">
                  {moreError}
                </Text>
              ) : null}
              {cursor ? (
                <Button
                  label="Load older scans"
                  variant="secondary"
                  loading={loadingMore}
                  onPress={() => void loadMore(cursor)}
                  testID="body-history-more"
                />
              ) : null}
            </View>
          );
        }}
      </QueryBlock>
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: space[3] } });
