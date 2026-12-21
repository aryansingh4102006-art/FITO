import { SCAN } from '@/test/scan-fixtures';
import {
  buildConfirmRequest,
  draftFromScan,
  draftTotals,
  hasErrors,
  itemNutrients,
  parseGrams,
  stepGrams,
  updateItem,
  validateDraft,
} from '../draft';

describe('scan draft', () => {
  it('starts from the AI estimate and totals the included items', () => {
    const draft = draftFromScan(SCAN);
    expect(draft.items.map((i) => [i.name, i.gramsText, i.included])).toEqual([
      ['Dal tadka', '150', true],
      ['Jeera rice', '160', true],
    ]);
    expect(itemNutrients(draft.items[0]!)).toEqual(SCAN.items[0]!.nutrients);
    expect(draftTotals(draft).kcal).toBe(
      SCAN.items[0]!.nutrients.kcal + SCAN.items[1]!.nutrients.kcal,
    );
  });

  it('rescales when grams change and drops removed items from the totals', () => {
    let draft = draftFromScan(SCAN);
    draft = updateItem(draft, '0', { gramsText: '300' });
    expect(itemNutrients(draft.items[0]!).kcal).toBe(348);
    draft = updateItem(draft, '1', { included: false });
    expect(draftTotals(draft).kcal).toBe(348);
  });

  it('steps grams by 10 within the allowed range', () => {
    const item = draftFromScan(SCAN).items[0]!;
    expect(stepGrams(item, 10)).toBe('160');
    expect(stepGrams({ ...item, gramsText: '5' }, -10)).toBe('1');
    expect(stepGrams({ ...item, gramsText: '1995' }, 10)).toBe('2000');
    // An unusable value steps from the AI estimate.
    expect(stepGrams({ ...item, gramsText: '' }, 10)).toBe('160');
  });

  it('parses grams strictly', () => {
    expect(parseGrams('150')).toBe(150);
    expect(parseGrams(' 80 ')).toBe(80);
    expect(parseGrams('0')).toBeNull();
    expect(parseGrams('2001')).toBeNull();
    expect(parseGrams('12.5')).toBeNull();
    expect(parseGrams('')).toBeNull();
  });

  it('validates names and grams, and requires one item', () => {
    let draft = updateItem(draftFromScan(SCAN), '0', { name: '  ', gramsText: '0' });
    let errors = validateDraft(draft);
    expect(errors.items['0']).toEqual({
      name: 'Enter a name for this food.',
      grams: 'Enter 1 to 2000 g.',
    });
    expect(hasErrors(errors)).toBe(true);

    // A removed item is not validated.
    draft = updateItem(draft, '0', { included: false });
    expect(hasErrors(validateDraft(draft))).toBe(false);

    draft = updateItem(draft, '1', { included: false });
    errors = validateDraft(draft);
    expect(errors.form).toBe('Keep at least one item to save this meal.');
  });

  it('builds the confirm request from the included, edited items', () => {
    let draft = draftFromScan(SCAN);
    draft = updateItem(draft, '0', { name: ' Moong dal ', gramsText: '200' });
    draft = updateItem(draft, '1', { included: false });
    expect(buildConfirmRequest(draft, 'lunch', '2026-12-20')).toEqual({
      meal: 'lunch',
      localDate: '2026-12-20',
      items: [{ itemId: '0', name: 'Moong dal', grams: 200 }],
    });
  });
});
