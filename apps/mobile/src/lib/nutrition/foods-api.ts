/**
 * Food database requests: manual logging, custom foods, favourites and recent foods. The app
 * sends a food reference and a portion; the server looks the food up and computes every nutrient,
 * so no calorie or macro value from the device is ever saved.
 */
import {
  customFoodListSchema,
  customFoodSchema,
  favouriteListSchema,
  foodDaySchema,
  recentFoodsSchema,
  type AddFoodEntriesRequest,
  type CustomFood,
  type CustomFoodList,
  type CustomFoodRequest,
  type FavouriteList,
  type FoodDay,
  type FoodRef,
  type RecentFoods,
  type UpdateFoodEntryRequest,
} from '@fito/shared';
import { session, type AuthorizedRequest } from '../auth/session';

export interface FoodsApi {
  /** Manual logging: the server computes every nutrient from the food and the portion. */
  addEntries(body: AddFoodEntriesRequest): Promise<FoodDay>;
  updateEntry(entryId: string, body: UpdateFoodEntryRequest): Promise<FoodDay>;
  listCustomFoods(): Promise<CustomFoodList>;
  createCustomFood(body: CustomFoodRequest): Promise<CustomFood>;
  updateCustomFood(id: string, body: CustomFoodRequest): Promise<CustomFood>;
  deleteCustomFood(id: string): Promise<void>;
  favourites(): Promise<FavouriteList>;
  setFavourite(ref: FoodRef, favourite: boolean): Promise<FavouriteList>;
  recentFoods(): Promise<RecentFoods>;
}

const favouritePath = (ref: FoodRef) =>
  `/api/v1/foods/favourites/${ref.source}/${encodeURIComponent(ref.id)}`;

export function createFoodsApi(authorized: <T>(req: AuthorizedRequest<T>) => Promise<T>): FoodsApi {
  return {
    addEntries: (body) =>
      authorized({
        method: 'POST',
        path: '/api/v1/food-logs/entries',
        body,
        schema: foodDaySchema,
      }),
    updateEntry: (entryId, body) =>
      authorized({
        method: 'PATCH',
        path: `/api/v1/food-logs/entries/${encodeURIComponent(entryId)}`,
        body,
        schema: foodDaySchema,
      }),
    listCustomFoods: () =>
      authorized({ method: 'GET', path: '/api/v1/foods/custom', schema: customFoodListSchema }),
    createCustomFood: (body) =>
      authorized({
        method: 'POST',
        path: '/api/v1/foods/custom',
        body,
        schema: customFoodSchema,
      }),
    updateCustomFood: (id, body) =>
      authorized({
        method: 'PUT',
        path: `/api/v1/foods/custom/${encodeURIComponent(id)}`,
        body,
        schema: customFoodSchema,
      }),
    deleteCustomFood: async (id) => {
      await authorized({
        method: 'DELETE',
        path: `/api/v1/foods/custom/${encodeURIComponent(id)}`,
        schema: null,
      });
    },
    favourites: () =>
      authorized({ method: 'GET', path: '/api/v1/foods/favourites', schema: favouriteListSchema }),
    setFavourite: (ref, favourite) =>
      authorized({
        method: favourite ? 'PUT' : 'DELETE',
        path: favouritePath(ref),
        schema: favouriteListSchema,
      }),
    recentFoods: () =>
      authorized({ method: 'GET', path: '/api/v1/foods/recents', schema: recentFoodsSchema }),
  };
}

export const foodsApi: FoodsApi = createFoodsApi((req) => session.authorized(req));
