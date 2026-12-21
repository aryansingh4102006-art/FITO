import type { WorkoutHistory } from '@fito/shared';
import { useFocusEffect } from 'expo-router';
import { History } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { describeError } from '@/lib/api/errors';
import { trainingApi, type TrainingApi } from '@/lib/training/api';
import { keys, trainingCache, useQuery } from '@/lib/training/cache';
import { Button, EmptyState, Screen, SectionHeader, Text } from '@/ui';
import { ErrorCard, LoadingCard } from '../components/QueryStates';
import { StackHeader } from '../components/StackHeader';
import { WorkoutCard } from '../components/WorkoutCard';
import { useWeightUnit } from '../hooks';

const monthOf = (localDate: string) => {
  const [y, m] = localDate.split('-').map(Number) as [number, number];
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
};

/** Every logged workout, newest first, 20 at a time. */
export function HistoryScreen({
  onBack,
  onOpenWorkout,
  api = trainingApi,
}: {
  onBack: () => void;
  onOpenWorkout: (sessionId: string) => void;
  api?: Pick<TrainingApi, 'history'>;
}) {
  const unit = useWeightUnit();
  const history = useQuery(keys.history, () => api.history());
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const { reload } = history;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const loadMore = async (current: WorkoutHistory) => {
    if (!current.nextCursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await api.history(current.nextCursor);
      trainingCache.put<WorkoutHistory>(keys.history, {
        sessions: [
          ...current.sessions,
          ...next.sessions.filter((s) => !current.sessions.some((c) => c.id === s.id)),
        ],
        nextCursor: next.nextCursor,
      });
    } catch (e) {
      setMoreError(describeError(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const data = history.state.status === 'ready' ? history.state.data : null;
  return (
    <Screen testID="history-screen">
      <StackHeader eyebrow="Training" title="History" onBack={onBack} />
      {history.state.status === 'loading' || history.state.status === 'idle' ? (
        <LoadingCard label="Loading your workouts…" />
      ) : null}
      {history.state.status === 'error' ? (
        <ErrorCard
          message={history.state.message}
          offline={history.state.offline}
          onRetry={() => void reload()}
          testID="history-error"
        />
      ) : null}
      {data && data.sessions.length === 0 ? (
        <EmptyState
          icon={History}
          title="No workouts yet"
          message="Finished workouts appear here with every set, volume and PR."
          testID="history-empty"
        />
      ) : null}
      {data?.sessions.map((s, i) => (
        <WorkoutGroup
          key={s.id}
          header={
            i === 0 || monthOf(data.sessions[i - 1]?.localDate ?? '') !== monthOf(s.localDate)
              ? monthOf(s.localDate)
              : null
          }
        >
          <WorkoutCard workout={s} unit={unit} onPress={() => onOpenWorkout(s.id)} />
        </WorkoutGroup>
      ))}
      {moreError ? (
        <Text variant="body.sm" color="danger">
          {moreError}
        </Text>
      ) : null}
      {data?.nextCursor ? (
        <Button
          label="Load older workouts"
          variant="secondary"
          loading={loadingMore}
          onPress={() => void loadMore(data)}
          testID="history-more"
        />
      ) : null}
    </Screen>
  );
}

function WorkoutGroup({ header, children }: { header: string | null; children: React.ReactNode }) {
  return (
    <>
      {header ? <SectionHeader title={header} /> : null}
      {children}
    </>
  );
}
