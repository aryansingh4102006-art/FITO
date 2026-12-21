import type { ReactNode } from 'react';
import { ErrorCard, LoadingCard } from '@/features/training/components/QueryStates';
import type { Section } from '../home-model';

/** A Home section's loading or error card, or its content once ready. */
export function SectionStatus<T>({
  section,
  loadingLabel,
  offlineMessage,
  testID,
  children,
}: {
  section: Section<T>;
  loadingLabel: string;
  offlineMessage: string;
  testID: string;
  children: (data: T) => ReactNode;
}) {
  if (section.status === 'ready') return <>{children(section.data)}</>;
  if (section.status === 'error')
    return (
      <ErrorCard
        message={section.message}
        offline={section.offline}
        offlineMessage={offlineMessage}
        onRetry={section.onRetry}
        testID={`${testID}-error`}
      />
    );
  return <LoadingCard label={loadingLabel} testID={`${testID}-loading`} />;
}
