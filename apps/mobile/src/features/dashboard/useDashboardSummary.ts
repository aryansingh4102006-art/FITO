import type { DashboardSummary } from '@fito/shared';
import { useMemo } from 'react';

/** `preview`: dev-only sample data. `account`: the signed-in user's own data. */
export type DashboardSource = 'preview' | 'account' | 'none';

export interface DashboardData {
  summary: DashboardSummary | null;
  source: DashboardSource;
}

export type PreviewBuilder = (today: Date) => DashboardSummary;

/**
 * The design-preview dataset exists in development builds only.
 * In release builds Metro inlines `__DEV__` as `false` and constant-folds this expression before
 * collecting dependencies, so `preview-data` (and its sample values) is not included in the bundle.
 */
const devPreviewBuilder: PreviewBuilder | null = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- conditional require keeps fixtures out of release bundles
    (require('./preview-data') as typeof import('./preview-data')).buildPreviewSummary
  : null;

/**
 * The preview dataset for Home in preview mode (development builds, no account). Signed-in users
 * never see it: Home shows their own targets instead (HomeScreen.tsx).
 */
export function selectDashboardData(
  today: Date,
  previewBuilder: PreviewBuilder | null = devPreviewBuilder,
): DashboardData {
  return previewBuilder
    ? { summary: previewBuilder(today), source: 'preview' }
    : { summary: null, source: 'none' };
}

export function useDashboardSummary(today: Date): DashboardData {
  const key = today.toDateString();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute once per calendar day, not per render
  return useMemo(() => selectDashboardData(today), [key]);
}
