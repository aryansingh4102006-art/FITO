/**
 * Food database state on the device: the user's custom foods, favourites and recent foods (one
 * cached copy each, cleared on account change), and the writes that change them.
 *
 * Every diary write returns the updated day, which goes straight into the diary store, so the
 * Nutrition tab and Home update at once without another request. Progress nutrition analytics
 * and the recent-foods list are marked stale and fetched again the next time they are shown.
 */
import {
  catalogueFoodViews,
  customFoodView,
  type AddFoodEntriesRequest,
  type CustomFood,
  type CustomFoodList,
  type CustomFoodRequest,
  type FavouriteList,
  type FoodDay,
  type FoodRef,
  type FoodView,
  type RecentFoods,
  type UpdateFoodEntryRequest,
} from '@fito/shared';
import { useMemo } from 'react';
import { session } from '../auth/session';
import { progressCache, progressKeys } from '../progress/cache';
import { createQueryCache, useQuery, type QueryCache, type QueryState } from '../training/cache';
import { diaryStore, type DiaryStore } from './diary';
import { foodsApi, type FoodsApi } from './foods-api';

export const foodCache: QueryCache = createQueryCache({
  getSession: session.getState,
  subscribeSession: session.subscribe,
});

export const foodKeys = {
  custom: 'custom',
  favourites: 'favourites',
  recents: 'recents',
};

export interface FoodActionDeps {
  api: FoodsApi;
  diary: Pick<DiaryStore, 'apply'>;
  cache: QueryCache;
  progress: QueryCache;
}

const byName = (a: CustomFood, b: CustomFood) => a.name.localeCompare(b.name);

export function createFoodActions(deps: FoodActionDeps) {
  const { api, diary, cache, progress } = deps;

  /** After any diary change: analytics and recents are refetched on their next visit. */
  const diaryChanged = (day: FoodDay) => {
    diary.apply(day);
    progress.invalidate('nutrition:');
    progress.invalidate(progressKeys.achievements);
    cache.invalidate(foodKeys.recents);
    return day;
  };

  const customList = (): CustomFood[] => {
    const state = cache.get<CustomFoodList>(foodKeys.custom);
    return state.status === 'ready' ? state.data.items : [];
  };

  return {
    diaryChanged,

    /** Adds foods to a meal. Throws ApiClientError on failure; nothing changes then. */
    logFoods: async (body: AddFoodEntriesRequest) => diaryChanged(await api.addEntries(body)),

    updateEntry: async (entryId: string, body: UpdateFoodEntryRequest) =>
      diaryChanged(await api.updateEntry(entryId, body)),

    async saveCustomFood(id: string | null, body: CustomFoodRequest): Promise<CustomFood> {
      const saved = id ? await api.updateCustomFood(id, body) : await api.createCustomFood(body);
      const others = customList().filter((f) => f.id !== saved.id);
      cache.put<CustomFoodList>(foodKeys.custom, { items: [...others, saved].sort(byName) });
      if (id) {
        cache.invalidate(foodKeys.favourites);
        cache.invalidate(foodKeys.recents);
      }
      return saved;
    },

    async deleteCustomFood(id: string): Promise<void> {
      await api.deleteCustomFood(id);
      cache.put<CustomFoodList>(foodKeys.custom, {
        items: customList().filter((f) => f.id !== id),
      });
      cache.invalidate(foodKeys.favourites);
      cache.invalidate(foodKeys.recents);
    },

    async setFavourite(ref: FoodRef, favourite: boolean): Promise<FavouriteList> {
      const list = await api.setFavourite(ref, favourite);
      cache.put<FavouriteList>(foodKeys.favourites, list);
      return list;
    },
  };
}

export type FoodActions = ReturnType<typeof createFoodActions>;

export const foodActions: FoodActions = createFoodActions({
  api: foodsApi,
  diary: diaryStore,
  cache: foodCache,
  progress: progressCache,
});

export function useCustomFoods(enabled = true) {
  return useQuery<CustomFoodList>(foodKeys.custom, () => foodsApi.listCustomFoods(), {
    enabled,
    cache: foodCache,
  });
}

export function useFavourites(enabled = true) {
  return useQuery<FavouriteList>(foodKeys.favourites, () => foodsApi.favourites(), {
    enabled,
    cache: foodCache,
  });
}

export function useRecentFoods(enabled = true) {
  return useQuery<RecentFoods>(foodKeys.recents, () => foodsApi.recentFoods(), {
    enabled,
    cache: foodCache,
  });
}

/** Everything searchable: the bundled catalogue plus the user's custom foods once loaded. */
export function useSearchableFoods(custom: QueryState<CustomFoodList>): readonly FoodView[] {
  const items = custom.status === 'ready' ? custom.data.items : null;
  return useMemo(
    () => (items ? [...items.map(customFoodView), ...catalogueFoodViews()] : catalogueFoodViews()),
    [items],
  );
}
