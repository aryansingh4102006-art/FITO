import type { ReactNode } from 'react';
import type { QueryState } from '@/lib/training/cache';
import { ErrorCard, LoadingCard } from '@/features/training/components/QueryStates';

const OFFLINE =
  'Connect to the internet to see your progress. Nothing you logged is lost: it is all on your FITO account.';

/** Loading, error (with a distinct offline state) or the ready content of one query. */
export function QueryBlock<T>({
  state,
  reload,
  loadingLabel,
  testID,
  children,
}: {
  state: QueryState<T>;
  reload: () => Promise<void>;
  loadingLabel: string;
  testID: string;
  children: (data: T) => ReactNode;
}) {
  if (state.status === 'ready') return <>{children(state.data)}</>;
  if (state.status === 'error')
    return (
      <ErrorCard
        message={state.message}
        offline={state.offline}
        offlineMessage={OFFLINE}
        onRetry={() => void reload()}
        testID={`${testID}-error`}
      />
    );
  return <LoadingCard label={loadingLabel} testID={`${testID}-loading`} />;
}
