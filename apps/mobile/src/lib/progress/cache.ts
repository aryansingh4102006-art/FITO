/**
 * The Progress tab's cached responses. Same behaviour as the training cache (shared copy per
 * key, refresh in place, offline state, cleared on account change), in a separate instance so
 * invalidating one feature's data never touches the other's.
 */
import { session } from '../auth/session';
import { createQueryCache, type QueryCache } from '../training/cache';
import type { TrendDays } from './api';

export const progressCache: QueryCache = createQueryCache({
  getSession: session.getState,
  subscribeSession: session.subscribe,
});

export const progressKeys = {
  body: 'body',
  goals: 'goals',
  training: 'training',
  strength: 'strength',
  nutrition: (days: TrendDays) => `nutrition:${days}`,
  achievements: 'achievements',
  measurements: 'measurements',
  photos: (pose: string | null) => `photos:${pose ?? 'all'}`,
  bodyScans: 'body-scans',
  bodyScan: (id: string) => `body-scan:${id}`,
};

/** After logging or editing body data: everything derived from it is fetched again. */
export function invalidateBodyData(cache: QueryCache = progressCache): void {
  for (const key of [
    progressKeys.body,
    progressKeys.goals,
    progressKeys.measurements,
    progressKeys.achievements,
  ])
    cache.invalidate(key);
}

/** After adding or deleting photos. */
export function invalidatePhotos(cache: QueryCache = progressCache): void {
  cache.invalidate('photos:');
  cache.invalidate(progressKeys.achievements);
}

/** After saving or deleting a body scan. */
export function invalidateBodyScans(cache: QueryCache = progressCache): void {
  cache.invalidate('body-scan');
}
