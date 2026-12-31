import {
  catalogueFoodViews,
  findCatalogueFood,
  scaleNutrients,
  type AddFoodEntriesRequest,
  type CustomFood,
  type FoodDay,
  type FoodLogEntry,
  type FoodView,
  type RecentFoods,
} from '@fito/shared';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Alert, Keyboard, KeyboardAvoidingView, Platform } from 'react-native';
import { diaryStore } from '@/lib/nutrition/diary';
import { createFoodActions, foodCache, foodKeys } from '@/lib/nutrition/foods';
import type { FoodsApi } from '@/lib/nutrition/foods-api';
import { createMealBasket, type MealBasket } from '@/lib/nutrition/meal-basket';
import { progressCache } from '@/lib/progress/cache';
import { renderScreen } from '@/test/render';
import { CustomFoodScreen, EntryEditScreen, FoodDetailScreen, FoodSearchScreen } from '..';
import { quantityPortion, stepServing } from '../components/QuantitySelector';

// Screens with long lists render slowly under jsdom on a busy machine.
jest.setTimeout(30_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const mockApi = {
  listCustomFoods: jest.fn(),
  favourites: jest.fn(),
  recentFoods: jest.fn(),
};
jest.mock('@/lib/nutrition/foods-api', () => ({
  foodsApi: {
    listCustomFoods: () => mockApi.listCustomFoods(),
    favourites: () => mockApi.favourites(),
    recentFoods: () => mockApi.recentFoods(),
  },
}));
jest.mock('@/lib/nutrition/api', () => ({ nutritionApi: { getDay: jest.fn() } }));

const DATE = '2026-12-20';
const NOW = new Date('2026-12-20T07:30:00.000Z');
const view = (id: string): FoodView => {
  const food = catalogueFoodViews().find((f) => f.ref.id === id);
  if (!food) throw new Error(id);
  return food;
};
const ROTI = view('roti');
const DAL = view('dal');

const BAR: CustomFood = {
  id: 'b'.repeat(24),
  name: 'Protein bar',
  brand: 'Acme',
  per100g: { kcal: 380, proteinG: 30, carbsG: 40, fatG: 10, fiberG: 5 },
  servings: [{ id: 's1', label: '1 bar', grams: 60 }],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function dayOf(entries: FoodLogEntry[]): FoodDay {
  const meals: FoodDay['meals'] = { breakfast: [], lunch: [], dinner: [], snack: [] };
  for (const e of entries) meals[e.meal].push(e);
  const kcal = entries.reduce((s, e) => s + e.nutrients.kcal, 0);
  return { date: DATE, totals: { kcal, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 }, meals };
}

function entry(over: Partial<FoodLogEntry> = {}): FoodLogEntry {
  return {
    id: 'e1',
    localDate: DATE,
    meal: 'lunch',
    name: ROTI.name,
    grams: 86,
    nutrients: scaleNutrients(ROTI.per100g, 86),
    source: 'manual',
    confidenceLevel: null,
    loggedAt: '2026-12-20T07:00:00.000Z',
    food: { source: 'catalog', id: 'roti' },
    portion: { unit: 'piece', amount: 2, label: '2 roti' },
    ...over,
  };
}

/** Fake writes, real food actions: the diary, progress and food caches are the app's own. */
function setup() {
  const api = {
    addEntries: jest.fn(async (_body: AddFoodEntriesRequest) => dayOf([entry()])),
    updateEntry: jest.fn(async () => dayOf([entry({ grams: 129 })])),
    createCustomFood: jest.fn(async () => BAR),
    updateCustomFood: jest.fn(async () => BAR),
    deleteCustomFood: jest.fn(async () => undefined),
    setFavourite: jest.fn(async () => ({ items: [ROTI] })),
    listCustomFoods: jest.fn(),
    favourites: jest.fn(),
    recentFoods: jest.fn(),
  } satisfies FoodsApi;
  const actions = createFoodActions({
    api,
    diary: diaryStore,
    cache: foodCache,
    progress: progressCache,
  });
  const basket: MealBasket = createMealBasket({
    getSession: () => ({ status: 'signedOut' }),
    subscribeSession: () => () => {},
    now: () => NOW,
  });
  return { api, actions, basket };
}

const RECENTS: RecentFoods = {
  recent: [
    {
      food: DAL,
      lastPortion: { unit: 'cup', amount: 1 },
      lastMeal: 'lunch',
      lastLoggedAt: '2026-12-19T07:00:00.000Z',
      count: 3,
    },
  ],
  frequent: [
    {
      food: DAL,
      lastPortion: { unit: 'cup', amount: 1 },
      lastMeal: 'lunch',
      lastLoggedAt: '2026-12-19T07:00:00.000Z',
      count: 3,
    },
  ],
};

beforeEach(() => {
  foodCache.invalidate('');
  mockApi.listCustomFoods.mockResolvedValue({ items: [BAR] });
  mockApi.favourites.mockResolvedValue({ items: [ROTI] });
  mockApi.recentFoods.mockResolvedValue(RECENTS);
});
afterEach(() => jest.restoreAllMocks());

function search(over: Partial<Parameters<typeof FoodSearchScreen>[0]> = {}) {
  const { actions, basket, api } = setup();
  const props = {
    date: DATE,
    meal: 'lunch' as const,
    onBack: jest.fn(),
    onOpenFood: jest.fn(),
    onCreateFood: jest.fn(),
    onLogged: jest.fn(),
    now: () => NOW,
    actions,
    basket,
    ...over,
  };
  return { props, api, basket };
}

describe('food search', () => {
  it('finds Indian foods by alternative spellings and opens one', async () => {
    const { props } = search();
    const user = userEvent.setup();
    await renderScreen(<FoodSearchScreen {...props} />);
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('food-query'), 'chapathi');
    });
    const row = await screen.findByTestId('food-roti');
    await user.press(row);
    expect(props.onOpenFood).toHaveBeenCalledWith({ source: 'catalog', id: 'roti' });
  });

  it('filters by category and includes the user’s own foods', async () => {
    const { props } = search();
    const user = userEvent.setup();
    await renderScreen(<FoodSearchScreen {...props} />);
    await user.press(screen.getByTestId('food-category-custom'));
    expect(await screen.findByTestId(`food-${BAR.id}`)).toBeOnTheScreen();
    expect(screen.getByTestId('food-count')).toHaveTextContent('1 food');
    await user.press(screen.getByTestId('food-category-fats_oils'));
    expect(screen.getByTestId('food-count')).toHaveTextContent('5 foods');
    expect(screen.queryByTestId(`food-${BAR.id}`)).toBeNull();
  });

  it('shows an empty state that offers to create the food', async () => {
    const { props } = search();
    const user = userEvent.setup();
    await renderScreen(<FoodSearchScreen {...props} />);
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('food-query'), 'qwxyz');
    });
    expect(await screen.findByTestId('food-empty')).toBeOnTheScreen();
    await user.press(screen.getByTestId('food-empty-create'));
    expect(props.onCreateFood).toHaveBeenCalledWith('qwxyz');
  });

  it('shows suggestions, favourites, frequent and recent foods while browsing', async () => {
    const { props } = search();
    const user = userEvent.setup();
    await renderScreen(<FoodSearchScreen {...props} />);
    expect(await screen.findByTestId('frequent-dal')).toBeOnTheScreen();
    expect(screen.getByTestId('recent-dal')).toBeOnTheScreen();
    expect(screen.getByTestId('favourite-roti')).toBeOnTheScreen();
    await user.press(screen.getByTestId('food-suggest-paneer'));
    expect(await screen.findByTestId('food-paneer')).toBeOnTheScreen();
  });

  it('shows a loading state, then an error with retry, for recent foods', async () => {
    let fail!: (e: Error) => void;
    mockApi.recentFoods.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const { props } = search();
    await renderScreen(<FoodSearchScreen {...props} />);
    expect(screen.getByText('Loading your recent foods…')).toBeOnTheScreen();
    await act(async () => fail(new Error('offline')));
    expect(await screen.findByTestId('food-recents-error')).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByTestId('food-recents-retry'));
    expect(await screen.findByTestId('recent-dal')).toBeOnTheScreen();
  });

  it('quick-adds several foods, the same one twice, and logs them in one request', async () => {
    const { props, api } = search();
    const user = userEvent.setup();
    progressCache.put('nutrition:30', { stale: true });
    await renderScreen(<FoodSearchScreen {...props} />);
    await user.press(await screen.findByTestId('frequent-dal-add'));
    await user.press(screen.getByTestId('recent-dal-add'));
    expect(screen.getByTestId('basket-log')).toHaveTextContent(/Log 2 foods to Lunch/);
    await user.press(screen.getByTestId('food-meal-dinner'));
    await user.press(screen.getByTestId('basket-log'));

    expect(api.addEntries).toHaveBeenCalledWith({
      localDate: DATE,
      meal: 'dinner',
      items: [
        { food: { source: 'catalog', id: 'dal' }, portion: { unit: 'cup', amount: 1 } },
        { food: { source: 'catalog', id: 'dal' }, portion: { unit: 'cup', amount: 1 } },
      ],
    });
    // No nutrient values are sent; the diary adopts the server's day.
    expect(JSON.stringify(api.addEntries.mock.calls[0])).not.toMatch(/kcal/);
    expect(props.onLogged).toHaveBeenCalled();
    expect(diaryStore.getDay(DATE)).toMatchObject({ status: 'ready' });
    expect(progressCache.get('nutrition:30').status).toBe('idle');
    expect(foodCache.get(foodKeys.recents).status).not.toBe('ready');
  });
});

describe('food detail', () => {
  function detail(
    food: FoodView = ROTI,
    over: Partial<Parameters<typeof FoodDetailScreen>[0]> = {},
  ) {
    const { actions, basket, api } = setup();
    basket.open(DATE, 'breakfast');
    const props = {
      food,
      mode: 'add' as const,
      onBack: jest.fn(),
      onLogged: jest.fn(),
      onAddAnother: jest.fn(),
      actions,
      basket,
      ...over,
    };
    return { props, api, basket };
  }

  it('keeps the Log button above the keyboard on Android (keyboard opt-in)', async () => {
    const realOS = Platform.OS;
    Platform.OS = 'android';
    try {
      jest.spyOn(Keyboard, 'addListener').mockImplementation((() => ({
        remove: jest.fn(),
      })) as unknown as typeof Keyboard.addListener);
      const seen: { behavior?: string; testID?: string }[] = [];
      const render = KeyboardAvoidingView.prototype.render;
      jest.spyOn(KeyboardAvoidingView.prototype, 'render').mockImplementation(function (
        this: KeyboardAvoidingView,
      ) {
        seen.push(this.props as { behavior?: string; testID?: string });
        return render.call(this);
      });
      const { props } = detail();
      await renderScreen(<FoodDetailScreen {...props} />);
      expect(seen.filter((p) => p.testID === 'food-detail').at(-1)?.behavior).toBe('padding');
      expect(screen.getByTestId('food-log')).toBeOnTheScreen();
    } finally {
      Platform.OS = realOS;
      jest.restoreAllMocks();
    }
  });

  it('recalculates nutrition as the quantity changes', async () => {
    const { props } = detail();
    const user = userEvent.setup();
    await renderScreen(<FoodDetailScreen {...props} />);
    const one = scaleNutrients(ROTI.per100g, 43).kcal;
    expect(screen.getByTestId('food-kcal')).toHaveTextContent(String(one));
    await user.press(screen.getByTestId('quantity-more'));
    expect(screen.getByTestId('quantity-amount')).toHaveTextContent('1½');
    expect(screen.getByTestId('food-kcal')).toHaveTextContent(
      String(scaleNutrients(ROTI.per100g, 64.5).kcal),
    );
    await user.press(screen.getByTestId('quantity-unit-g'));
    expect(screen.getByTestId('quantity-grams')).toHaveDisplayValue('65');
    await user.press(screen.getByTestId('quantity-preset-200'));
    expect(screen.getByTestId('food-kcal')).toHaveTextContent('598');
    expect(screen.getByTestId('food-source')).toHaveTextContent(/#174075/);
  });

  it('blocks invalid quantities', async () => {
    const { props, api } = detail();
    const user = userEvent.setup();
    await renderScreen(<FoodDetailScreen {...props} />);
    await user.press(screen.getByTestId('quantity-unit-g'));
    await user.clear(screen.getByTestId('quantity-grams'));
    await user.type(screen.getByTestId('quantity-grams'), '2500');
    expect(screen.getByText('Enter whole grams from 1 to 2000.')).toBeOnTheScreen();
    expect(screen.getByTestId('food-log')).toBeDisabled();
    await user.press(screen.getByTestId('food-log'));
    expect(api.addEntries).not.toHaveBeenCalled();
  });

  it('logs with anything already picked, or adds to the basket', async () => {
    const { props, api, basket } = detail();
    basket.add(DAL, { unit: 'cup', amount: 1 });
    const user = userEvent.setup();
    await renderScreen(<FoodDetailScreen {...props} />);
    expect(screen.getByTestId('food-log')).toHaveTextContent('Log 2 foods to Breakfast');
    await user.press(screen.getByTestId('food-add-another'));
    expect(props.onAddAnother).toHaveBeenCalled();
    expect(basket.get().items).toHaveLength(2);
    await user.press(screen.getByTestId('food-log'));
    expect(api.addEntries.mock.calls[0]?.[0].items).toHaveLength(3);
    expect(basket.get().items).toHaveLength(0);
    expect(props.onLogged).toHaveBeenCalled();
  });

  it('marks approximate values and toggles favourites', async () => {
    const { props, api } = detail(DAL);
    const user = userEvent.setup();
    await renderScreen(<FoodDetailScreen {...props} />);
    expect(screen.getByTestId('food-approximate')).toHaveTextContent(/Typical recipe/);
    const heart = await screen.findByTestId('food-favourite');
    await user.press(heart);
    expect(api.setFavourite).toHaveBeenCalledWith({ source: 'catalog', id: 'dal' }, true);
  });

  it('shows a save error and keeps the basket', async () => {
    const { props, api, basket } = detail();
    api.addEntries.mockRejectedValueOnce(new Error('Network down'));
    const user = userEvent.setup();
    await renderScreen(<FoodDetailScreen {...props} />);
    await user.press(screen.getByTestId('food-log'));
    expect(await screen.findByTestId('food-save-error')).toBeOnTheScreen();
    expect(props.onLogged).not.toHaveBeenCalled();
    expect(basket.get().items).toHaveLength(0);
  });
});

describe('editing diary entries', () => {
  it('changes the quantity and meal of an entry', async () => {
    const { actions, api } = setup();
    const e = entry();
    const user = userEvent.setup();
    await renderScreen(
      <FoodDetailScreen
        food={ROTI}
        mode="edit"
        entry={e}
        onBack={jest.fn()}
        onLogged={jest.fn()}
        onAddAnother={jest.fn()}
        actions={actions}
      />,
    );
    expect(screen.getByTestId('quantity-amount')).toHaveTextContent('2');
    await user.press(screen.getByTestId('quantity-more'));
    await user.press(screen.getByTestId('food-detail-meal-dinner'));
    await user.press(screen.getByTestId('entry-save'));
    expect(api.updateEntry).toHaveBeenCalledWith('e1', {
      portion: { unit: 'piece', amount: 2.5 },
      meal: 'dinner',
    });
  });

  it('removes an entry only after confirming in the dialog', async () => {
    const { actions } = setup();
    const e = entry();
    const after = dayOf([]);
    const deleteEntry = jest.spyOn(diaryStore, 'deleteEntry').mockResolvedValue(after);
    const onLogged = jest.fn();
    const user = userEvent.setup();
    await renderScreen(
      <FoodDetailScreen
        food={ROTI}
        mode="edit"
        entry={e}
        onBack={jest.fn()}
        onLogged={onLogged}
        onAddAnother={jest.fn()}
        actions={actions}
      />,
    );
    await user.press(screen.getByTestId('entry-remove'));
    expect(screen.getByTestId('entry-remove-dialog-title')).toHaveTextContent(
      `Remove ${ROTI.name}?`,
    );
    expect(screen.getByTestId('entry-remove-dialog-message')).toHaveTextContent(
      'It will be deleted from this day.',
    );
    expect(screen.getByTestId('entry-remove-dialog-confirm')).toHaveTextContent('Remove');

    await user.press(screen.getByTestId('entry-remove-dialog-cancel'));
    expect(screen.queryByTestId('entry-remove-dialog')).toBeNull();
    expect(deleteEntry).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('entry-remove'));
    await user.press(screen.getByTestId('entry-remove-dialog-confirm'));
    await waitFor(() => expect(onLogged).toHaveBeenCalledWith(after));
    expect(deleteEntry).toHaveBeenCalledTimes(1);
    expect(deleteEntry).toHaveBeenCalledWith('e1');
  });

  it('edits AI scan entries in grams only', async () => {
    diaryStore.apply(
      dayOf([
        entry({
          id: 'scan1',
          source: 'ai_scan',
          food: null,
          portion: null,
          grams: 160,
          name: 'Jeera rice',
        }),
      ]),
    );
    await renderScreen(
      <EntryEditScreen entryId="scan1" date={DATE} onBack={jest.fn()} onDone={jest.fn()} />,
    );
    expect(screen.getByTestId('food-detail')).toBeOnTheScreen();
    expect(screen.getByTestId('quantity-grams')).toHaveDisplayValue('160');
    expect(screen.queryByTestId('quantity-unit-piece')).toBeNull();
    expect(screen.queryByTestId('food-favourite')).toBeNull();
  });
});

describe('custom foods', () => {
  function form(foodId: string | null = null) {
    const { actions, api } = setup();
    const props = { foodId, onBack: jest.fn(), onSaved: jest.fn(), onDeleted: jest.fn(), actions };
    return { props, api };
  }

  async function fill(user: ReturnType<typeof userEvent.setup>, values: Record<string, string>) {
    for (const [id, text] of Object.entries(values)) {
      await user.clear(screen.getByTestId(id));
      await user.type(screen.getByTestId(id), text);
    }
  }

  it('validates values before sending them', async () => {
    const { props, api } = form();
    const user = userEvent.setup();
    await renderScreen(<CustomFoodScreen {...props} />);
    await fill(user, {
      'custom-food-name': 'Protein bar',
      'custom-food-kcal': '50',
      'custom-food-proteinG': '30',
      'custom-food-carbsG': '40',
      'custom-food-fatG': '10',
    });
    await user.press(screen.getByTestId('custom-food-save'));
    expect(screen.getByTestId('custom-food-kcal-message')).toHaveTextContent(/do not match/);
    expect(api.createCustomFood).not.toHaveBeenCalled();
  });

  it('creates a food with servings', async () => {
    const { props, api } = form();
    const user = userEvent.setup();
    await renderScreen(<CustomFoodScreen {...props} />);
    await fill(user, {
      'custom-food-name': 'Protein bar',
      'custom-food-kcal': '380',
      'custom-food-proteinG': '30',
      'custom-food-carbsG': '40',
      'custom-food-fatG': '10,5',
    });
    await user.press(screen.getByTestId('custom-serving-add'));
    await fill(user, { 'custom-serving-0-label': '1 bar', 'custom-serving-0-grams': '60' });
    expect(screen.getByTestId('custom-food-estimate')).toHaveTextContent(/about 375 kcal/);
    await user.press(screen.getByTestId('custom-food-save'));
    expect(api.createCustomFood).toHaveBeenCalledWith({
      name: 'Protein bar',
      brand: null,
      per100g: { kcal: 380, proteinG: 30, carbsG: 40, fatG: 10.5, fiberG: 0 },
      servings: [{ label: '1 bar', grams: 60 }],
    });
    expect(props.onSaved).toHaveBeenCalledWith(BAR);
  });

  it('edits and deletes the user’s own food', async () => {
    const { props, api } = form(BAR.id);
    const alert = jest.spyOn(Alert, 'alert');
    const user = userEvent.setup();
    await renderScreen(<CustomFoodScreen {...props} />);
    expect(await screen.findByTestId('custom-food-name')).toHaveDisplayValue('Protein bar');
    await fill(user, { 'custom-food-name': 'Choc bar' });
    await user.press(screen.getByTestId('custom-food-save'));
    expect(api.updateCustomFood).toHaveBeenCalledWith(
      BAR.id,
      expect.objectContaining({ name: 'Choc bar' }),
    );
    await user.press(screen.getByTestId('custom-food-delete'));
    expect(screen.getByTestId('custom-food-delete-dialog-title')).toHaveTextContent(
      'Delete Protein bar?',
    );
    expect(api.deleteCustomFood).not.toHaveBeenCalled();

    // Cancel first: nothing is deleted.
    await user.press(screen.getByTestId('custom-food-delete-dialog-cancel'));
    expect(screen.queryByTestId('custom-food-delete-dialog')).toBeNull();
    expect(api.deleteCustomFood).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('custom-food-delete'));
    await user.press(screen.getByTestId('custom-food-delete-dialog-confirm'));
    expect(api.deleteCustomFood).toHaveBeenCalledTimes(1);
    expect(api.deleteCustomFood).toHaveBeenCalledWith(BAR.id);
    expect(props.onDeleted).toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('shows the existing error alert when deleting a food fails', async () => {
    const { props, api } = form(BAR.id);
    api.deleteCustomFood.mockRejectedValueOnce(new Error('offline'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await renderScreen(<CustomFoodScreen {...props} />);
    await screen.findByTestId('custom-food-name');
    await user.press(screen.getByTestId('custom-food-delete'));
    await user.press(screen.getByTestId('custom-food-delete-dialog-confirm'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Couldn't delete", expect.any(String)));
    expect(props.onDeleted).not.toHaveBeenCalled();
    expect(screen.getByTestId('custom-food-delete')).toBeEnabled();
  });
});

describe('quantity helpers', () => {
  it('steps servings by quarters below one and halves above', () => {
    expect(stepServing(1, 1)).toBe(1.5);
    expect(stepServing(1, -1)).toBe(0.75);
    expect(stepServing(0.25, -1)).toBe(0.25);
    expect(stepServing(20, 1)).toBe(20);
  });

  it('accepts only whole grams in range', () => {
    expect(quantityPortion({ unit: 'g', amount: 0, text: '' })).toBeNull();
    expect(quantityPortion({ unit: 'g', amount: 0, text: '0' })).toBeNull();
    expect(quantityPortion({ unit: 'g', amount: 150, text: '150' })).toEqual({
      unit: 'g',
      amount: 150,
    });
    expect(findCatalogueFood('roti')).toBeDefined();
  });
});
