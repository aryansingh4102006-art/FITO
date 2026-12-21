/**
 * The food diary, one local day at a time (GET /food-logs?date=). Shared by Home (today's totals)
 * and the Nutrition tab, and updated in place after a scan is saved or an entry is deleted, so
 * every screen shows the same numbers. Cleared whenever the signed-in account changes.
 */
import type { FoodDay } from '@fito/shared';
import { useSyncExternalStore } from 'react';
import { describeError } from '../api/errors';
import { session, type SessionState } from '../auth/session';
import { nutritionApi, type NutritionApi } from './api';

export type DayState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; day: FoodDay; refreshing: boolean }
  | { status: 'error'; message: string };

const IDLE: DayState = { status: 'idle' };

export interface DiaryStoreDeps {
  api: Pick<NutritionApi, 'getDay' | 'deleteEntry'>;
  getSession: () => SessionState;
  subscribeSession: (listener: () => void) => () => void;
}

export function createDiaryStore(deps: DiaryStoreDeps) {
  let days = new Map<string, DayState>();
  let ownerId: string | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();

  const emit = () => listeners.forEach((listener) => listener());
  const set = (date: string, next: DayState) => {
    days = new Map(days).set(date, next);
    emit();
  };

  deps.subscribeSession(() => {
    const s = deps.getSession();
    const userId = s.status === 'signedIn' ? s.user.id : null;
    if (userId !== ownerId) {
      ownerId = userId;
      generation += 1; // drop responses for the previous account
      if (days.size > 0) {
        days = new Map();
        emit();
      }
    }
  });

  return {
    getDay: (date: string): DayState => days.get(date) ?? IDLE,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Loads a day. Keeps showing the last value while refreshing. */
    async load(date: string): Promise<void> {
      const startedAt = generation;
      const current = days.get(date);
      set(
        date,
        current?.status === 'ready' ? { ...current, refreshing: true } : { status: 'loading' },
      );
      try {
        const day = await deps.api.getDay(date);
        if (startedAt === generation) set(date, { status: 'ready', day, refreshing: false });
      } catch (error) {
        if (startedAt !== generation) return;
        const latest = days.get(date);
        set(
          date,
          latest?.status === 'ready'
            ? { ...latest, refreshing: false }
            : { status: 'error', message: describeError(error) },
        );
      }
    },

    /** Adopts a day returned by a write (saving a scan, deleting an entry). */
    apply(day: FoodDay): void {
      set(day.date, { status: 'ready', day, refreshing: false });
    },

    /** Deletes an entry. Throws ApiClientError on failure; the day is unchanged then. */
    async deleteEntry(entryId: string): Promise<FoodDay> {
      const startedAt = generation;
      const day = await deps.api.deleteEntry(entryId);
      if (startedAt === generation) set(day.date, { status: 'ready', day, refreshing: false });
      return day;
    },
  };
}

export type DiaryStore = ReturnType<typeof createDiaryStore>;

export const diaryStore: DiaryStore = createDiaryStore({
  api: nutritionApi,
  getSession: session.getState,
  subscribeSession: session.subscribe,
});

export function useFoodDay(date: string): DayState {
  return useSyncExternalStore(
    diaryStore.subscribe,
    () => diaryStore.getDay(date),
    () => diaryStore.getDay(date),
  );
}
