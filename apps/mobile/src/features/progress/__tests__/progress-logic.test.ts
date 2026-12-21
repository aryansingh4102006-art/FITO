import type {
  Achievement,
  NutritionTrend,
  ProgressPhoto,
  ProgressPhotoImage,
  TrainingBucket,
  TrainingProgress,
} from '@fito/shared';
import type { SessionState } from '@/lib/auth/session';
import { createPhotoImageStore } from '@/lib/progress/photo-images';
import {
  areaPath,
  monotonePath,
  nearestIndex,
  niceStep,
  polylineLength,
  scale,
  valueDomain,
} from '@/ui/charts/geometry';
import { EMPTY_FORM, buildLogRequest, buildReplaceRequest, formFromEntry } from '../body-form';
import { highlights } from '../components/Achievements';
import { weightSeriesFor } from '../components/BodyCards';
import { nutritionBars } from '../components/NutritionCard';
import { trainingBars } from '../components/TrainingCards';
import { IMPERIAL, METRIC, formatMassDelta, massFromKg, massToKg } from '../format';
import { photoRefFromParams } from '../photo-params';
import { summarize } from '../screens/MeasurementsScreen';
import { groupByMonth } from '../screens/PhotosScreen';
import { weightNear } from '../screens/PhotoViewerScreens';

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({}));

const ID = 'a'.repeat(24);

describe('chart geometry', () => {
  it('picks readable steps', () => {
    expect(niceStep(10)).toBe(2.5);
    expect(niceStep(100)).toBe(25);
    expect(niceStep(7)).toBe(2);
    expect(niceStep(0)).toBe(1);
  });

  it('rounds the domain outwards and keeps zero for bars', () => {
    const d = valueDomain([81.3, 79.6, 80.2]);
    expect(d.min).toBeLessThanOrEqual(79.6);
    expect(d.max).toBeGreaterThanOrEqual(81.3);
    expect(d.ticks[0]).toBe(d.min);
    expect(d.ticks.at(-1)).toBe(d.max);
    expect(valueDomain([120, 340], { zero: true }).min).toBe(0);
    expect(valueDomain([]).ticks).toEqual([0, 1]);
  });

  it('pads a flat series so the line sits inside the chart', () => {
    const d = valueDomain([80, 80, 80]);
    expect(d.min).toBeLessThan(80);
    expect(d.max).toBeGreaterThan(80);
  });

  it('includes a target value in range', () => {
    expect(valueDomain([80, 82], { include: [70] }).min).toBeLessThanOrEqual(70);
  });

  it('scales linearly and centres a degenerate domain', () => {
    expect(scale(5, 0, 10, 0, 100)).toBe(50);
    expect(scale(3, 3, 3, 0, 100)).toBe(50);
  });

  it('builds a monotone curve that never overshoots the data', () => {
    const points = [
      { x: 0, y: 10 },
      { x: 10, y: 20 },
      { x: 20, y: 20 },
      { x: 30, y: 5 },
    ];
    const d = monotonePath(points);
    expect(d.startsWith('M0,10')).toBe(true);
    expect(d.endsWith('30,5')).toBe(true);
    // Every control point's y stays between its segment's endpoints.
    const numbers = [...d.matchAll(/C([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+) /g)];
    numbers.forEach((m, i) => {
      const a = points[i]?.y ?? 0;
      const b = points[i + 1]?.y ?? 0;
      for (const y of [Number(m[2]), Number(m[4])]) {
        expect(y).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-6);
        expect(y).toBeLessThanOrEqual(Math.max(a, b) + 1e-6);
      }
    });
    expect(monotonePath([])).toBe('');
    expect(monotonePath([{ x: 1, y: 2 }])).toBe('M1,2');
    expect(areaPath(points, 50).endsWith('L30,50L0,50Z')).toBe(true);
  });

  it('measures lengths and finds the nearest point', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 3, y: 4 },
      { x: 10, y: 4 },
    ];
    expect(polylineLength(pts)).toBe(12);
    expect(nearestIndex(pts, 2)).toBe(1);
    expect(nearestIndex(pts, 7)).toBe(2);
    expect(nearestIndex(pts, -5)).toBe(0);
    expect(nearestIndex([], 3)).toBe(-1);
  });
});

describe('body form', () => {
  it('converts imperial input to metric for the server', () => {
    const form = {
      ...EMPTY_FORM,
      weight: '176.4',
      sites: { ...EMPTY_FORM.sites, waist: '32' },
    };
    const result = buildLogRequest(form, '2026-12-20', IMPERIAL);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request.localDate).toBe('2026-12-20');
    expect(result.request.weightKg).toBeCloseTo(80.01, 1);
    expect(result.request.circumferencesCm?.waist).toBeCloseTo(81.28, 1);
  });

  it('accepts decimal commas and requires at least one value', () => {
    const ok = buildLogRequest({ ...EMPTY_FORM, bodyFat: '18,5' }, '2026-12-20', METRIC);
    expect(ok.ok && ok.request.bodyFatPct).toBe(18.5);
    const empty = buildLogRequest(EMPTY_FORM, '2026-12-20', METRIC);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.errors.form).toBeTruthy();
  });

  it('flags non-numbers and out-of-range values in the user’s units', () => {
    const bad = buildLogRequest({ ...EMPTY_FORM, weight: 'abc' }, '2026-12-20', METRIC);
    expect(!bad.ok && bad.errors.weight).toBe('Enter a number.');
    const light = buildLogRequest({ ...EMPTY_FORM, weight: '20' }, '2026-12-20', IMPERIAL);
    expect(!light.ok && light.errors.weight).toBe('Enter a weight between 66 and 661 lb.');
    const arm = buildLogRequest(
      { ...EMPTY_FORM, sites: { ...EMPTY_FORM.sites, arms: '1' } },
      '2026-12-20',
      IMPERIAL,
    );
    expect(!arm.ok && arm.errors.arms).toBe('Enter a measurement between 4 and 98 in.');
  });

  it('round-trips a stored entry for editing', () => {
    const entry = {
      id: ID,
      localDate: '2026-12-19',
      measuredAt: '2026-12-19T08:00:00.000Z',
      weightKg: 80,
      bodyFatPct: null,
      circumferencesCm: {
        chest: 100,
        waist: null,
        hips: null,
        arms: null,
        thighs: null,
        calves: null,
      },
      source: 'manual' as const,
    };
    const form = formFromEntry(entry, METRIC);
    expect(form.weight).toBe('80');
    expect(form.sites.chest).toBe('100');
    expect(form.sites.waist).toBe('');
    const replaced = buildReplaceRequest(form, METRIC);
    expect(replaced.ok && replaced.request).toEqual({
      weightKg: 80,
      circumferencesCm: { chest: 100 },
    });
    expect(summarize(entry, METRIC)).toContain('Chest');
  });

  it('converts and formats masses', () => {
    expect(massFromKg(100, IMPERIAL)).toBeCloseTo(220.5, 1);
    expect(massToKg(220.46, IMPERIAL)).toBeCloseTo(100, 1);
    expect(formatMassDelta(-1.25, METRIC)).toMatch(/^[−-]1\.3 kg$/);
  });
});

describe('weight series and photos', () => {
  const points = [
    { localDate: '2025-01-10', value: 90 },
    { localDate: '2026-11-01', value: 84 },
    { localDate: '2026-12-01', value: 82 },
    { localDate: '2026-12-15', value: 81 },
  ];

  it('limits the daily view to 90 days and groups weeks and months', () => {
    expect(weightSeriesFor(points, 'day', '2026-12-20').map((p) => p.value)).toEqual([84, 82, 81]);
    expect(weightSeriesFor(points, 'month', '2026-12-20')).toHaveLength(3);
    expect(
      weightSeriesFor(points, 'week', '2026-12-20').every((p) => p.localDate >= '2025-12-20'),
    ).toBe(true);
  });

  it('finds the weigh-in nearest before a photo', () => {
    expect(weightNear(points, '2026-12-10')?.value).toBe(82);
    expect(weightNear(points, '2024-01-01')?.value).toBe(90);
    expect(weightNear([], '2026-12-10')).toBeNull();
  });

  it('groups photos by month, newest first', () => {
    const photo = (id: string, localDate: string): ProgressPhoto => ({
      id: id.repeat(24),
      pose: 'front',
      localDate,
      createdAt: `${localDate}T12:00:00.000Z`,
      width: 1080,
      height: 1440,
    });
    const groups = groupByMonth([
      photo('a', '2026-12-18'),
      photo('b', '2026-12-02'),
      photo('c', '2026-11-20'),
    ]);
    expect(groups.map(([m, ps]) => [m, ps.length])).toEqual([
      ['2026-12-01', 2],
      ['2026-11-01', 1],
    ]);
  });

  it('only accepts well-formed photo route params', () => {
    expect(photoRefFromParams(ID, 'side', '2026-12-01')).toEqual({
      id: ID,
      pose: 'side',
      localDate: '2026-12-01',
    });
    expect(photoRefFromParams('../x', 'side', '2026-12-01')).toBeNull();
    expect(photoRefFromParams(ID, 'top', '2026-12-01')).toBeNull();
    expect(photoRefFromParams(ID, 'front', 'yesterday')).toBeNull();
    expect(photoRefFromParams(undefined, 'front', '2026-12-01')).toBeNull();
  });
});

describe('training and nutrition bars', () => {
  const bucket = (start: string, extra: Partial<TrainingBucket> = {}): TrainingBucket => ({
    start,
    sessions: 0,
    activeDays: 0,
    volumeKg: 0,
    sets: 0,
    durationSec: 0,
    ...extra,
  });

  it('shows the last 12 weeks or 12 months', () => {
    const weeks = Array.from({ length: 26 }, (_, i) =>
      bucket(`2026-${String(Math.floor(i / 4) + 1).padStart(2, '0')}-0${(i % 4) + 1}`, {
        activeDays: i % 4,
        durationSec: 5400,
      }),
    );
    const months = Array.from({ length: 12 }, (_, i) =>
      bucket(`2026-${String(i + 1).padStart(2, '0')}-01`, { sessions: i, volumeKg: i * 1000 }),
    );
    const progress = { weeks, months } as unknown as TrainingProgress;
    const w = trainingBars(progress, 'week', 'days');
    expect(w).toHaveLength(12);
    expect(w.at(-1)?.value).toBe(weeks.at(-1)?.activeDays);
    expect(trainingBars(progress, 'week', 'time')[0]?.value).toBe(90);
    const m = trainingBars(progress, 'month', 'volume');
    expect(m).toHaveLength(12);
    expect(m[11]?.value).toBe(11000);
  });

  it('uses daily bars up to a month and weekly averages of logged days beyond', () => {
    const day = (localDate: string, kcal: number, entries = 1) => ({
      localDate,
      kcal,
      proteinG: 100,
      carbsG: 200,
      fatG: 60,
      entries,
      target: null,
    });
    const short = { days: [day('2026-12-19', 2000), day('2026-12-20', 0, 0)] } as NutritionTrend;
    const bars = nutritionBars(short, 'kcal');
    expect(bars.map((b) => b.value)).toEqual([2000, 0]);
    expect(bars[1]?.title).toContain('nothing logged');

    // 35 days starting on a Monday: five full weeks. The first week has 2,000 kcal on two
    // logged days and five empty ones, so its average is 2,000 (not 2,000 × 2 / 7).
    const days = Array.from({ length: 35 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10);
      return i < 2 ? day(d, 2000) : i < 7 ? day(d, 0, 0) : day(d, 2500);
    });
    const weekly = nutritionBars({ days } as NutritionTrend, 'kcal');
    expect(weekly).toHaveLength(5);
    expect(weekly[0]?.value).toBe(2000);
    expect(weekly[1]?.value).toBe(2500);
  });
});

describe('achievement highlights', () => {
  const a = (
    id: string,
    achieved: boolean,
    current: number,
    target: number,
    on: string | null = null,
  ): Achievement => ({
    id,
    category: 'training',
    title: id,
    description: id,
    achieved,
    achievedOn: on,
    progress: { current, target },
  });

  it('orders unlocked by date and picks the closest next one', () => {
    const { unlocked, next } = highlights([
      a('old', true, 1, 1, '2026-01-01'),
      a('new', true, 1, 1, '2026-12-01'),
      a('far', false, 1, 100),
      a('close', false, 9, 10),
    ]);
    expect(unlocked.map((x) => x.id)).toEqual(['new', 'old']);
    expect(next?.id).toBe('close');
    expect(highlights([a('done', true, 1, 1, '2026-01-01')]).next).toBeNull();
  });
});

describe('photo image store', () => {
  function setup() {
    let state: SessionState = { status: 'signedIn', user: { id: ID } } as SessionState;
    const listeners = new Set<() => void>();
    const resolvers: ((v: ProgressPhotoImage) => void)[] = [];
    const photoImage = jest.fn(
      () => new Promise<ProgressPhotoImage>((resolve) => resolvers.push(resolve)),
    );
    const store = createPhotoImageStore({
      api: { photoImage },
      getSession: () => state,
      subscribeSession: (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
    });
    const switchUser = (id: string | null) => {
      state = (id ? { status: 'signedIn', user: { id } } : { status: 'signedOut' }) as SessionState;
      listeners.forEach((l) => l());
    };
    const image: ProgressPhotoImage = {
      id: 'p1',
      variant: 'thumb',
      mimeType: 'image/jpeg',
      data: 'QUJD',
    };
    return { store, photoImage, resolvers, switchUser, image };
  }

  it('loads once, shares in-flight requests and holds a data URI', async () => {
    const { store, photoImage, resolvers, image } = setup();
    const first = store.load('p1', 'thumb');
    const second = store.load('p1', 'thumb');
    expect(photoImage).toHaveBeenCalledTimes(1);
    expect(store.get('p1', 'thumb').status).toBe('loading');
    resolvers[0]?.(image);
    await Promise.all([first, second]);
    expect(store.get('p1', 'thumb')).toEqual({
      status: 'ready',
      uri: 'data:image/jpeg;base64,QUJD',
    });
    await store.load('p1', 'thumb');
    expect(photoImage).toHaveBeenCalledTimes(1);
  });

  it('keeps at most six full-size images in memory', async () => {
    const { store, resolvers, image } = setup();
    const loads = Array.from({ length: 7 }, (_, i) => store.load(`f${i}`, 'full'));
    resolvers.forEach((r) => r(image));
    await Promise.all(loads);
    expect(store.get('f0', 'full').status).toBe('idle');
    expect(store.get('f6', 'full').status).toBe('ready');
  });

  it('forgets a deleted photo and drops everything on clear', async () => {
    const { store, resolvers, image } = setup();
    const loads = [store.load('p1', 'thumb'), store.load('p1', 'full'), store.load('p2', 'thumb')];
    resolvers.forEach((r) => r(image));
    await Promise.all(loads);
    store.forget('p1');
    expect(store.get('p1', 'thumb').status).toBe('idle');
    expect(store.get('p1', 'full').status).toBe('idle');
    expect(store.get('p2', 'thumb').status).toBe('ready');
    store.clear();
    expect(store.get('p2', 'thumb').status).toBe('idle');
  });

  it('never shows one account’s photos to the next, even when a request finishes late', async () => {
    const { store, resolvers, switchUser, image } = setup();
    switchUser(ID);
    const loaded = store.load('p1', 'thumb');
    resolvers[0]?.(image);
    await loaded;
    const late = store.load('p2', 'thumb');
    switchUser('b'.repeat(24));
    expect(store.get('p1', 'thumb').status).toBe('idle');
    resolvers[1]?.(image);
    await late;
    expect(store.get('p2', 'thumb').status).toBe('idle');
  });

  it('records failures so the tile can offer a retry', async () => {
    const photoImage = jest.fn(() => Promise.reject(new Error('boom')));
    const store = createPhotoImageStore({
      api: { photoImage },
      getSession: () => ({ status: 'signedOut' }) as SessionState,
      subscribeSession: () => () => undefined,
    });
    await store.load('p1', 'thumb');
    expect(store.get('p1', 'thumb').status).toBe('error');
  });
});
