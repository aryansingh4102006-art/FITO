import type { FoodDay, FoodLogEntry } from '@fito/shared';
import { act, screen, userEvent } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { renderScreen } from '@/test/render';
import { NutritionScreen } from '../screens/NutritionScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('@/lib/auth/useSession', () => ({
  useSession: () => ({ status: 'signedIn', user: { id: 'a'.repeat(24) } }),
}));

const mockGetDay = jest.fn<Promise<FoodDay>, [string]>();
const mockDeleteEntry = jest.fn<Promise<FoodDay>, [string]>();
jest.mock('@/lib/nutrition/api', () => ({
  nutritionApi: {
    getDay: (date: string) => mockGetDay(date),
    deleteEntry: (id: string) => mockDeleteEntry(id),
  },
}));

const NOW = new Date('2026-12-20T07:30:00.000Z');

function entry(id: string, meal: FoodLogEntry['meal'], name: string, kcal: number): FoodLogEntry {
  return {
    id,
    localDate: '2026-12-20',
    meal,
    name,
    grams: 150,
    nutrients: { kcal, proteinG: 10, carbsG: 20, fatG: 5, fiberG: 3 },
    source: 'ai_scan',
    confidenceLevel: 'high',
    loggedAt: '2026-12-20T07:00:00.000Z',
  };
}

function day(date: string, entries: FoodLogEntry[]): FoodDay {
  const meals: FoodDay['meals'] = { breakfast: [], lunch: [], dinner: [], snack: [] };
  for (const e of entries) meals[e.meal].push(e);
  const kcal = entries.reduce((s, e) => s + e.nutrients.kcal, 0);
  return { date, totals: { kcal, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 }, meals };
}

afterEach(() => jest.restoreAllMocks());

describe('Nutrition tab', () => {
  it('shows the day by meal with totals, and opens the scanner', async () => {
    const dal = entry('e1', 'lunch', 'Dal tadka', 174);
    mockGetDay.mockResolvedValue(day('2026-12-20', [dal]));
    const onScanFood = jest.fn();
    const user = userEvent.setup();
    await renderScreen(<NutritionScreen onScanFood={onScanFood} now={() => NOW} />);

    expect(await screen.findByTestId('day-summary')).toBeOnTheScreen();
    expect(screen.getByTestId('day-label')).toHaveTextContent('Today');
    expect(screen.getByTestId('day-kcal-eaten')).toHaveTextContent('174');
    expect(screen.getByTestId('meal-lunch')).toHaveTextContent(/Dal tadka/);
    expect(screen.getByTestId('meal-breakfast')).toHaveTextContent(/Nothing logged yet/);

    await user.press(screen.getByTestId('nutrition-scan'));
    expect(onScanFood).toHaveBeenCalledTimes(1);
  });

  it('moves between days but not into the future', async () => {
    mockGetDay.mockImplementation(async (date) => day(date, []));
    const user = userEvent.setup();
    await renderScreen(<NutritionScreen onScanFood={jest.fn()} now={() => NOW} />);
    await screen.findByTestId('day-summary');

    await user.press(screen.getByTestId('day-next'));
    expect(screen.getByTestId('day-label')).toHaveTextContent('Today');

    await user.press(screen.getByTestId('day-prev'));
    expect(screen.getByTestId('day-label')).toHaveTextContent('Yesterday');
    expect(mockGetDay).toHaveBeenCalledWith('2026-12-19');
  });

  it('deletes an entry after confirmation and updates the totals', async () => {
    const dal = entry('e1', 'lunch', 'Dal tadka', 174);
    mockGetDay.mockResolvedValue(day('2026-12-20', [dal]));
    mockDeleteEntry.mockResolvedValue(day('2026-12-20', []));
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    const user = userEvent.setup();
    await renderScreen(<NutritionScreen onScanFood={jest.fn()} now={() => NOW} />);
    await screen.findByTestId('entry-e1');

    await user.press(screen.getByTestId('entry-e1-delete'));
    await act(async () => undefined);
    expect(mockDeleteEntry).toHaveBeenCalledWith('e1');
    expect(screen.queryByTestId('entry-e1')).toBeNull();
    expect(screen.getByTestId('day-kcal-eaten')).toHaveTextContent('0');
  });
});
