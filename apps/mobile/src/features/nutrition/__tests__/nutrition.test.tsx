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
    const alert = jest.spyOn(Alert, 'alert');
    const user = userEvent.setup();
    await renderScreen(<NutritionScreen onScanFood={jest.fn()} now={() => NOW} />);
    await screen.findByTestId('entry-e1');

    await user.press(screen.getByTestId('entry-e1-delete'));
    expect(screen.getByTestId('nutrition-delete-dialog-title')).toHaveTextContent(
      'Delete Dal tadka?',
    );
    expect(screen.getByTestId('nutrition-delete-dialog-message')).toHaveTextContent(
      'It will be removed from this day.',
    );
    expect(screen.getByTestId('nutrition-delete-dialog-confirm')).toHaveTextContent('Delete');
    expect(mockDeleteEntry).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('nutrition-delete-dialog-confirm'));
    await act(async () => undefined);
    expect(mockDeleteEntry).toHaveBeenCalledTimes(1);
    expect(mockDeleteEntry).toHaveBeenCalledWith('e1');
    expect(screen.queryByTestId('nutrition-delete-dialog')).toBeNull();
    expect(screen.queryByTestId('entry-e1')).toBeNull();
    expect(screen.getByTestId('day-kcal-eaten')).toHaveTextContent('0');
    expect(alert).not.toHaveBeenCalled();
  });

  it('keeps the entry when the delete is cancelled', async () => {
    mockDeleteEntry.mockClear();
    const dal = entry('e1', 'lunch', 'Dal tadka', 174);
    mockGetDay.mockResolvedValue(day('2026-12-20', [dal]));
    const user = userEvent.setup();
    await renderScreen(<NutritionScreen onScanFood={jest.fn()} now={() => NOW} />);
    await screen.findByTestId('entry-e1');

    await user.press(screen.getByTestId('entry-e1-delete'));
    await user.press(screen.getByTestId('nutrition-delete-dialog-cancel'));
    expect(screen.queryByTestId('nutrition-delete-dialog')).toBeNull();
    expect(mockDeleteEntry).not.toHaveBeenCalled();
    expect(screen.getByTestId('entry-e1')).toBeOnTheScreen();
  });

  it('shows the existing error alert when the delete fails', async () => {
    mockDeleteEntry.mockClear();
    const dal = entry('e1', 'lunch', 'Dal tadka', 174);
    mockGetDay.mockResolvedValue(day('2026-12-20', [dal]));
    mockDeleteEntry.mockRejectedValueOnce(new Error('offline'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await renderScreen(<NutritionScreen onScanFood={jest.fn()} now={() => NOW} />);
    await screen.findByTestId('entry-e1');

    await user.press(screen.getByTestId('entry-e1-delete'));
    await user.press(screen.getByTestId('nutrition-delete-dialog-confirm'));
    await act(async () => undefined);
    expect(alert).toHaveBeenCalledWith("Couldn't delete", expect.any(String));
    expect(screen.getByTestId('entry-e1')).toBeOnTheScreen();
  });
});
