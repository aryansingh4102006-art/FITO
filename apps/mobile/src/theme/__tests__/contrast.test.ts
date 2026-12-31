/**
 * WCAG 2.x contrast of the colour tokens (DESIGN_SYSTEM.md §1.4). Assertions compare unrounded
 * ratios; the rounded values in the design system are for display only.
 */
import { colors, dataColors, gradients } from '../tokens';

/** sRGB channel (0-255) to linear light, per WCAG 2.x. */
function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance of a `#RRGGBB` colour. */
function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Not a #RRGGBB colour: ${hex}`);
  const [, r = '', g = '', b = ''] = match;
  const at = (part: string) => channel(parseInt(part, 16));
  return 0.2126 * at(r) + 0.7152 * at(g) + 0.0722 * at(b);
}

/** WCAG contrast ratio between two `#RRGGBB` colours, from 1 to 21. */
function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const AA = 4.5;

/** Every surface text can sit on: the flat backgrounds and each hero-card gradient colour. */
const SURFACES: Record<string, string> = {
  bg: colors.bg,
  bgElevated: colors.bgElevated,
  card: colors.card,
  cardPressed: colors.cardPressed,
  ...Object.fromEntries(gradients.heroCard.map((c, i) => [`heroCard[${i}]`, c])),
};

const TEXT = ['textPrimary', 'textSecondary', 'textMuted'] as const;

describe('contrast()', () => {
  it('returns 21:1 for black on white, in either order', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 10);
    expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21, 10);
  });

  it('returns 1:1 for a colour on itself', () => {
    expect(contrast(colors.card, colors.card)).toBeCloseTo(1, 10);
  });
});

describe('text colour contrast (WCAG AA, 4.5:1)', () => {
  const cases = TEXT.flatMap((text) =>
    Object.entries(SURFACES).map(([surface, bg]) => [text, surface, bg] as const),
  );

  it.each(cases)('%s on %s is at least 4.5:1', (text, _surface, bg) => {
    expect(contrast(colors[text], bg)).toBeGreaterThanOrEqual(AA);
  });

  it('covers the four flat backgrounds and every hero gradient colour', () => {
    expect(Object.keys(SURFACES)).toEqual(
      expect.arrayContaining(['bg', 'bgElevated', 'card', 'cardPressed']),
    );
    expect(Object.keys(SURFACES)).toHaveLength(4 + gradients.heroCard.length);
  });
});

describe('other token pairs', () => {
  it('onPrimary on primary is at least 4.5:1', () => {
    expect(contrast(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(AA);
  });

  it.each(['protein', 'carbs', 'fat'] as const)('macro colour %s is at least 6:1 on card', (k) => {
    expect(contrast(dataColors[k], colors.card)).toBeGreaterThanOrEqual(6);
  });
});

describe('text hierarchy', () => {
  it('keeps textMuted darker than textSecondary, and textSecondary darker than textPrimary', () => {
    expect(luminance(colors.textMuted)).toBeLessThan(luminance(colors.textSecondary));
    expect(luminance(colors.textSecondary)).toBeLessThan(luminance(colors.textPrimary));
  });

  it('keeps the levels visibly apart on card', () => {
    // Each step is a clear contrast drop on the same surface, not just a different hex value.
    const on = (k: (typeof TEXT)[number]) => contrast(colors[k], colors.card);
    expect(on('textPrimary') / on('textSecondary')).toBeGreaterThan(1.3);
    expect(on('textSecondary') / on('textMuted')).toBeGreaterThan(1.3);
  });
});
