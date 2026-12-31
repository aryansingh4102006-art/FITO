/**
 * Nutrient labels never split mid-word ("PROTEI/N", "CALORIE/S").
 *
 * Jest has no text layout, so this checks two things: that the labels (and the per-100 g values)
 * are kept to one line and allowed to shrink only so far, and, with a model of the flex layout,
 * that every phone width and font scale leaves each label room at that smallest size. The model
 * uses the minimum widths the components actually render with.
 */
import type { Nutrients } from '@fito/shared';
import { act, render, screen, within } from '@testing-library/react-native';
import { Dimensions, type ScaledSize, StyleSheet } from 'react-native';
import { LABEL_WIDTH, MIN_LABEL_SCALE, minLabelBox, NutrientPills } from '@/features/scan';
import { Per100Row } from '../screens/FoodDetailScreen';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const NUTRIENTS: Nutrients = { kcal: 348, proteinG: 21, carbsG: 46, fatG: 10, fiberG: 18 };
const PER100 = { kcal: 145, proteinG: 8.6, carbsG: 19.2, fatG: 4.3, fiberG: 7.5 };

/** Widths at font scale 1 measured on the realme 12 Pro (label.sm and numeric.md + unit). */
const MEASURED = { protein: 52.6, calories: 59.3, kcalValue: 58 };
const GAP = 8;
const PILL_CHROME = 18;
/** Page padding plus card padding (food item, scan result, scan item), and page padding only (scan saved). */
const CHROME = [80, 40];
const WIDTHS = Array.from({ length: 161 }, (_, i) => 320 + i); // 320–480 dp
const SCALES = [0.85, 0.9, 1, 1.1, 1.15, 1.2, 1.3, 1.5, 2];

const window0 = Dimensions.get('window');
const screen0 = Dimensions.get('screen');
async function setFontScale(fontScale: number) {
  const window: ScaledSize = { ...window0, fontScale };
  await act(() => Dimensions.set({ window, screen: screen0 }));
}
afterEach(async () => {
  await act(() => Dimensions.set({ window: window0, screen: screen0 }));
});

const flat = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

function expectOneLineLabel(text: string) {
  const node = screen.getByText(text);
  expect(node.props.numberOfLines).toBe(1);
  expect(node.props.adjustsFontSizeToFit).toBe(true);
  expect(node.props.minimumFontScale).toBe(MIN_LABEL_SCALE);
}

// The flex layout, as Yoga resolves it: items wrap when their minimum widths do not fit.
const cap = (s: number) => Math.min(s, 1.3);
function pills(row: number, s: number) {
  const pairMin = (minLabelBox(LABEL_WIDTH.pill, s) + PILL_CHROME) * 2 + GAP;
  const oneLine = pairMin * 2 + GAP <= row;
  const pill = oneLine ? (row - 3 * GAP) / 4 : (row - GAP) / 2;
  return { pairMin, oneLine, pill, labelRoom: pill - PILL_CHROME };
}
function per100(row: number, s: number) {
  const column = minLabelBox(LABEL_WIDTH.per100, s);
  const mins = [column * 3 + 2 * GAP, column * 2 + GAP] as const;
  const oneLine = mins[0] + GAP + mins[1] <= row;
  // Wrapped, the group of three has the narrower columns.
  return { mins, oneLine, column: oneLine ? (row - 4 * GAP) / 5 : (row - 2 * GAP) / 3 };
}

describe('macro pills', () => {
  it('keeps every label on one line', async () => {
    await render(<NutrientPills nutrients={NUTRIENTS} testID="macros" />);
    for (const label of ['Protein', 'Carbs', 'Fat', 'Fibre']) expectOneLineLabel(label);
  });

  it('groups the pills in pairs that can wrap 2×2', async () => {
    await render(<NutrientPills nutrients={NUTRIENTS} testID="macros" />);
    expect(flat('macros')).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', gap: GAP });
    const first = within(screen.getByTestId('macros-pair-0'));
    const second = within(screen.getByTestId('macros-pair-1'));
    expect(first.getByText('Protein')).toBeOnTheScreen();
    expect(first.getByText('Carbs')).toBeOnTheScreen();
    expect(second.getByText('Fat')).toBeOnTheScreen();
    expect(second.getByText('Fibre')).toBeOnTheScreen();
  });

  it.each([0.9, 1, 1.3, 2])('sizes the pairs for font scale %s', async (s) => {
    await setFontScale(s);
    await render(<NutrientPills nutrients={NUTRIENTS} testID="macros" />);
    expect(flat('macros-pair-0').minWidth).toBe(pills(0, s).pairMin);
    expect(flat('macros-pair-1').minWidth).toBe(pills(0, s).pairMin);
  });

  it('shows the same values', async () => {
    await render(<NutrientPills nutrients={{ ...NUTRIENTS, fatG: 4.34 }} testID="macros" />);
    expect(screen.getByLabelText('Protein 21 grams')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fat 4.3 grams')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fibre 18 grams')).toBeOnTheScreen();
  });

  it('leaves the compact one-line form alone', async () => {
    await render(<NutrientPills nutrients={NUTRIENTS} compact testID="macros" />);
    expect(screen.getByTestId('macros')).toHaveTextContent('P 21g · C 46g · F 10g · F 18g');
    expect(screen.queryByTestId('macros-pair-0')).toBeNull();
  });
});

describe('per 100 g row', () => {
  it('keeps every label, and the values, on one line', async () => {
    await render(<Per100Row per100g={PER100} fiberReported />);
    for (const label of ['Calories', 'Protein', 'Carbs', 'Fat', 'Fibre']) expectOneLineLabel(label);
    expectOneLineLabel('145 kcal');
    expectOneLineLabel('8.6 g');
  });

  it('groups the columns 3 + 2 so the row can wrap', async () => {
    await render(<Per100Row per100g={PER100} fiberReported />);
    const first = within(screen.getByTestId('food-per100-group-0'));
    const second = within(screen.getByTestId('food-per100-group-1'));
    for (const label of ['Calories', 'Protein', 'Carbs'])
      expect(first.getByText(label)).toBeTruthy();
    for (const label of ['Fat', 'Fibre']) expect(second.getByText(label)).toBeTruthy();
  });

  it.each([0.9, 1, 1.3, 2])('sizes the groups for font scale %s', async (s) => {
    await setFontScale(s);
    await render(<Per100Row per100g={PER100} fiberReported />);
    const [three, two] = per100(0, s).mins;
    expect(flat('food-per100-group-0')).toMatchObject({
      flexBasis: 16,
      flexGrow: 3,
      minWidth: three,
    });
    expect(flat('food-per100-group-1')).toMatchObject({ flexBasis: 8, flexGrow: 2, minWidth: two });
  });

  it('shows the same values', async () => {
    await render(<Per100Row per100g={PER100} fiberReported={false} />);
    for (const value of ['145 kcal', '8.6 g', '19.2 g', '4.3 g', '–']) {
      expect(screen.getByText(value)).toBeOnTheScreen();
    }
    expect(screen.getByLabelText('Calories 145 kcal')).toBeOnTheScreen();
  });
});

describe('layout at every width and font scale', () => {
  it('keeps the realme 12 Pro (360 dp) layout as it was at font scale 0.9 and 1', () => {
    for (const s of [0.9, 1]) {
      // Before: four flex-1 pills and five flex-1 columns, 8 dp apart, in a 280 dp card.
      expect(pills(280, s)).toMatchObject({ oneLine: true, pill: 64 });
      expect(per100(280, s)).toMatchObject({ oneLine: true, column: 49.6 });
    }
  });

  it('wraps on small phones and with large text', () => {
    expect(pills(240, 1).oneLine).toBe(false); // 320 dp
    expect(per100(240, 1).oneLine).toBe(false);
    expect(pills(280, 1.3).oneLine).toBe(false); // 360 dp, largest text
    expect(per100(280, 1.3).oneLine).toBe(false);
    expect(pills(331, 1.3).oneLine).toBe(true); // 411 dp, largest text
  });

  it('always leaves PROTEIN, CALORIES and the kcal value room without splitting', () => {
    const tight: string[] = [];
    for (const chrome of CHROME) {
      for (const w of WIDTHS) {
        for (const s of SCALES) {
          const row = w - chrome;
          const need = (width: number) => width * cap(s) * MIN_LABEL_SCALE;
          const { labelRoom } = pills(row, s);
          const { column } = per100(row, s);
          if (labelRoom < need(MEASURED.protein)) tight.push(`pill ${w}dp ×${s}`);
          if (column < need(MEASURED.calories)) tight.push(`calories ${w}dp ×${s}`);
          if (column < need(MEASURED.kcalValue)) tight.push(`kcal ${w}dp ×${s}`);
        }
      }
    }
    expect(tight).toEqual([]);
  });
});
