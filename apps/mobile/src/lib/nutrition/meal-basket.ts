/**
 * Foods picked for one meal before they are logged together. Lives across the search and detail
 * screens; holds food references and portions only (the server computes the nutrients). The same
 * food can be added more than once. Cleared after logging and whenever the account changes.
 */
import {
  mealForHour,
  portionNutrients,
  sumNutrients,
  type AddFoodEntriesRequest,
  type FoodView,
  type Meal,
  type Nutrients,
  type Portion,
} from '@fito/shared';
import { useSyncExternalStore } from 'react';
import { session, type SessionState } from '../auth/session';

export interface BasketItem {
  key: string;
  food: FoodView;
  portion: Portion;
}

export interface BasketState {
  date: string | null;
  meal: Meal;
  items: readonly BasketItem[];
}

export function createMealBasket(deps: {
  getSession: () => SessionState;
  subscribeSession: (listener: () => void) => () => void;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  let state: BasketState = { date: null, meal: mealForHour(now().getHours()), items: [] };
  let counter = 0;
  let ownerId: string | null = null;
  const listeners = new Set<() => void>();
  const set = (next: BasketState) => {
    state = next;
    listeners.forEach((l) => l());
  };

  deps.subscribeSession(() => {
    const s = deps.getSession();
    const userId = s.status === 'signedIn' ? s.user.id : null;
    if (userId !== ownerId) {
      ownerId = userId;
      set({ ...state, items: [] });
    }
  });

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Starts a meal for a day. Keeps the picked foods when it is the same day. */
    open(date: string, meal: Meal) {
      set({ date, meal, items: state.date === date ? state.items : [] });
    },
    setMeal(meal: Meal) {
      set({ ...state, meal });
    },
    add(food: FoodView, portion: Portion): BasketItem {
      counter += 1;
      const item = { key: `b${counter}`, food, portion };
      set({ ...state, items: [...state.items, item] });
      return item;
    },
    remove(key: string) {
      set({ ...state, items: state.items.filter((i) => i.key !== key) });
    },
    clear() {
      set({ ...state, items: [] });
    },
    /** The log request for the picked foods, plus an optional extra one. */
    request(extra?: { food: FoodView; portion: Portion }): AddFoodEntriesRequest | null {
      if (!state.date) return null;
      const items = [...state.items, ...(extra ? [extra] : [])].map((i) => ({
        food: i.food.ref,
        portion: i.portion,
      }));
      return { localDate: state.date, meal: state.meal, items };
    },
  };
}

export type MealBasket = ReturnType<typeof createMealBasket>;

export const mealBasket: MealBasket = createMealBasket({
  getSession: session.getState,
  subscribeSession: session.subscribe,
});

export function useMealBasket(basket: MealBasket = mealBasket): BasketState {
  return useSyncExternalStore(basket.subscribe, basket.get, basket.get);
}

/** A preview of the picked foods' totals. The saved values come from the server. */
export function basketTotals(items: readonly BasketItem[]): Nutrients {
  return sumNutrients(
    items.flatMap((i) => {
      const n = portionNutrients(i.food, i.portion);
      return n ? [n.nutrients] : [];
    }),
  );
}
