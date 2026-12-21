import { describe, expect, it } from 'vitest';
import {
  BODY_SCAN_DISCLAIMER,
  bodyFatRangeLabel,
  bodyScanRequestSchema,
  bodyScanSchema,
  compareBodyScans,
  PHOTO_QUALITY_COPY,
  PHOTO_QUALITY_ISSUES,
  saveBodyScanRequestSchema,
  type BodyScan,
} from '../src';

const scan = (overrides: Partial<BodyScan> = {}): BodyScan => ({
  id: 'a'.repeat(24),
  status: 'saved',
  createdAt: '2026-11-01T08:00:00.000Z',
  localDate: '2026-11-01',
  poses: ['front', 'side'],
  analysable: true,
  qualityIssues: [],
  summary: 'Balanced.',
  observations: [{ area: 'shoulders', note: 'Rounded delts.', confidenceLevel: 'medium' }],
  posture: { assessable: false, notes: [] },
  trackingSuggestions: [],
  bodyFatEstimate: { lowPct: 18, highPct: 23, confidenceLevel: 'low' },
  overallConfidence: 'medium',
  limitations: [],
  disclaimer: BODY_SCAN_DISCLAIMER,
  photoIds: [],
  expiresAt: null,
  ...overrides,
});

const JPEG = 'A'.repeat(200);
const UUID = '0b6f7a9e-2c1d-4c3e-9f5a-1b2c3d4e5f60';

describe('bodyScanRequestSchema', () => {
  it('accepts one to three distinct poses', () => {
    const photos = (['front', 'side', 'back'] as const).map((pose) => ({
      pose,
      image: { mimeType: 'image/jpeg' as const, data: JPEG },
    }));
    expect(bodyScanRequestSchema.safeParse({ requestId: UUID, photos }).success).toBe(true);
    expect(bodyScanRequestSchema.safeParse({ requestId: UUID, photos: [] }).success).toBe(false);
    expect(
      bodyScanRequestSchema.safeParse({ requestId: UUID, photos: [photos[0], photos[0]] }).success,
    ).toBe(false);
  });

  it('accepts only JPEG base64 and a uuid request id', () => {
    const png = [{ pose: 'front', image: { mimeType: 'image/png', data: JPEG } }];
    expect(bodyScanRequestSchema.safeParse({ requestId: UUID, photos: png }).success).toBe(false);
    const raw = [
      { pose: 'front', image: { mimeType: 'image/jpeg', data: 'not base64!'.repeat(20) } },
    ];
    expect(bodyScanRequestSchema.safeParse({ requestId: UUID, photos: raw }).success).toBe(false);
    const ok = [{ pose: 'front', image: { mimeType: 'image/jpeg', data: JPEG } }];
    expect(bodyScanRequestSchema.safeParse({ requestId: 'abc', photos: ok }).success).toBe(false);
  });
});

describe('bodyScanSchema', () => {
  it('refuses a fractional body-fat figure (no false precision)', () => {
    const bad = scan({ bodyFatEstimate: { lowPct: 18.4, highPct: 23, confidenceLevel: 'low' } });
    expect(bodyScanSchema.safeParse(bad).success).toBe(false);
    expect(bodyScanSchema.safeParse(scan()).success).toBe(true);
  });
});

describe('saveBodyScanRequestSchema', () => {
  it('defaults to no photos and accepts only ids', () => {
    expect(saveBodyScanRequestSchema.parse({}).photoIds).toEqual([]);
    expect(saveBodyScanRequestSchema.safeParse({ photoIds: ['../etc'] }).success).toBe(false);
  });
});

describe('compareBodyScans', () => {
  it('lines up areas, poses, days and ranges without claiming progress', () => {
    const previous = scan();
    const current = scan({
      id: 'b'.repeat(24),
      localDate: '2026-12-01',
      poses: ['front', 'back'],
      observations: [
        { area: 'shoulders', note: 'Fuller delts.', confidenceLevel: 'medium' },
        { area: 'back', note: 'Visible lat width.', confidenceLevel: 'low' },
      ],
      bodyFatEstimate: { lowPct: 16, highPct: 21, confidenceLevel: 'low' },
    });
    const c = compareBodyScans(previous, current);
    expect(c.daysBetween).toBe(30);
    expect(c.sharedPoses).toEqual(['front']);
    expect(c.areas).toEqual([
      { area: 'shoulders', previous: 'Rounded delts.', current: 'Fuller delts.' },
      { area: 'back', previous: null, current: 'Visible lat width.' },
    ]);
    // Overlapping ranges: the photos can't tell the two apart.
    expect(c.bodyFat?.overlapping).toBe(true);
  });

  it('handles scans without a body-fat estimate', () => {
    const c = compareBodyScans(scan({ bodyFatEstimate: null }), scan({ bodyFatEstimate: null }));
    expect(c.bodyFat).toBeNull();
    const one = compareBodyScans(scan({ bodyFatEstimate: null }), scan());
    expect(one.bodyFat).toMatchObject({ previous: null, overlapping: false });
  });
});

describe('copy', () => {
  it('labels ranges and has a tip for every quality issue', () => {
    expect(bodyFatRangeLabel({ lowPct: 18, highPct: 24 })).toBe('18–24%');
    for (const issue of PHOTO_QUALITY_ISSUES) expect(PHOTO_QUALITY_COPY[issue].tip).toBeTruthy();
  });
});
