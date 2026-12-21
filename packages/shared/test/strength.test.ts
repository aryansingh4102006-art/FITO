import { describe, expect, it } from 'vitest';
import { bestEstimatedOneRepMax, estimateOneRepMax, sessionVolumeKg } from '../src';

describe('estimateOneRepMax (Epley)', () => {
  it('returns the lifted weight for a single', () => {
    expect(estimateOneRepMax(140, 1)).toBe(140);
  });

  it('estimates from a multi-rep set', () => {
    // 100 * (1 + 5/30) = 116.67
    expect(estimateOneRepMax(100, 5)).toBe(116.7);
  });

  it('refuses unreliable or invalid input', () => {
    expect(estimateOneRepMax(60, 13)).toBeNull();
    expect(estimateOneRepMax(60, 0)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(60, 2.5)).toBeNull();
    expect(estimateOneRepMax(Number.NaN, 5)).toBeNull();
  });
});

describe('session volume and best e1RM', () => {
  const sets = [
    { weightKg: 60, reps: 10, type: 'warmup' as const },
    { weightKg: 100, reps: 5 },
    { weightKg: 105, reps: 3, type: 'working' as const },
    { weightKg: 80, reps: 8, type: 'drop' as const },
  ];

  it('excludes warm-up sets from volume', () => {
    // 500 + 315 + 640
    expect(sessionVolumeKg(sets)).toBe(1455);
  });

  it('picks the highest estimate across working sets', () => {
    // 100x5 → 116.7, 105x3 → 115.5, 80x8 → 101.3
    expect(bestEstimatedOneRepMax(sets)).toBe(116.7);
  });

  it('returns null when nothing can be estimated', () => {
    expect(bestEstimatedOneRepMax([{ weightKg: 20, reps: 20 }])).toBeNull();
    expect(bestEstimatedOneRepMax([])).toBeNull();
  });
});
