import { maxFontSizeMultiplier } from '@/theme';

/**
 * Nutrient labels (label.sm: 11 sp semibold, uppercase, 0.8 letter spacing) sit in narrow equal
 * columns. A single word has no break point, so when it is wider than its column Android splits
 * it mid-word ("PROTEI/N"). The labels stay on one line and may shrink down to this scale; past
 * that their row wraps instead, so a label is never split, cut short or shrunk further.
 */
export const MIN_LABEL_SCALE = 0.75;

/**
 * Width at font scale 1 of the widest label in each row, measured on Android and rounded up:
 * PROTEIN ≈ 52.6 dp in the macro pills, CALORIES ≈ 59.3 dp in the per-100 g row.
 */
export const LABEL_WIDTH = { pill: 54, per100: 61 } as const;

/** The narrowest box a label `labelWidth` wide (at font scale 1) fits in, fully shrunk. */
export function minLabelBox(labelWidth: number, fontScale: number): number {
  return Math.ceil(labelWidth * Math.min(fontScale, maxFontSizeMultiplier) * MIN_LABEL_SCALE);
}
