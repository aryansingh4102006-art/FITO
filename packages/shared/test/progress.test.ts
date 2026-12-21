import { describe, expect, it } from 'vitest';
import {
  addMonths,
  bucketSessions,
  changeOver,
  daysBetween,
  evaluateAchievements,
  groupSeries,
  logMeasurementRequestSchema,
  mondayOf,
  monthOf,
  nutritionTrendQuerySchema,
  replaceMeasurementRequestSchema,
  setGoalsRequestSchema,
  trailingAverage,
  updateConsentsRequestSchema,
  uploadProgressPhotoRequestSchema,
  weekStreaks,
  weightGoalProgress,
  type AchievementFacts,
} from '../src';

const pts = (...pairs: [string, number][]) =>
  pairs.map(([localDate, value]) => ({ localDate, value }));

describe('calendar helpers', () => {
  it('finds months and day gaps', () => {
    expect(monthOf('2026-12-20')).toBe('2026-12-01');
    expect(addMonths('2026-12-20', 1)).toBe('2027-01-01');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-01');
    expect(addMonths('2026-01-15', -12)).toBe('2025-01-01');
    expect(daysBetween('2026-12-01', '2026-12-20')).toBe(19);
    expect(daysBetween('2026-12-20', '2026-12-01')).toBe(-19);
  });
});

describe('groupSeries', () => {
  const daily = pts(
    ['2026-11-30', 80], // Monday
    ['2026-12-02', 82],
    ['2026-12-07', 79], // next Monday
    ['2026-12-13', 81],
  );
  it('keeps the daily series as is', () => {
    expect(groupSeries(daily, 'day')).toEqual(daily);
  });
  it('averages by Monday-first week, dated by the Monday', () => {
    expect(groupSeries(daily, 'week')).toEqual(pts(['2026-11-30', 81], ['2026-12-07', 80]));
  });
  it('averages by calendar month', () => {
    expect(groupSeries(daily, 'month')).toEqual(pts(['2026-11-01', 80], ['2026-12-01', 80.67]));
  });
});

describe('trailingAverage', () => {
  it('averages the last 7 calendar days, not the last 7 entries', () => {
    const series = pts(['2026-12-01', 80], ['2026-12-03', 82], ['2026-12-09', 78]);
    expect(trailingAverage(series, 7)).toEqual(
      pts(['2026-12-01', 80], ['2026-12-03', 81], ['2026-12-09', 80]),
    );
  });
});

describe('changeOver', () => {
  it('compares the latest value with the one at the start of the window', () => {
    const series = pts(
      ['2026-11-01', 84],
      ['2026-11-15', 83],
      ['2026-12-01', 82],
      ['2026-12-20', 81],
    );
    expect(changeOver(series, 30)).toEqual({
      from: { localDate: '2026-11-15', value: 83 },
      to: { localDate: '2026-12-20', value: 81 },
      delta: -2,
    });
  });
  it('falls back to the oldest value inside the window, and needs two points', () => {
    expect(changeOver(pts(['2026-12-10', 80], ['2026-12-20', 80.5]), 30)?.delta).toBe(0.5);
    expect(changeOver(pts(['2026-12-20', 80]), 30)).toBeNull();
    expect(changeOver([], 30)).toBeNull();
  });
});

describe('weightGoalProgress', () => {
  const goal = { targetKg: 76, startKg: 84, startDate: '2026-10-01' };

  it('tracks a weight-loss goal with dated milestones', () => {
    const progress = weightGoalProgress(
      goal,
      pts(
        ['2026-09-01', 70],
        ['2026-10-01', 84],
        ['2026-10-20', 81.9],
        ['2026-11-15', 79.8],
        ['2026-12-20', 80],
      ),
    );
    expect(progress.direction).toBe('lose');
    expect(progress.currentKg).toBe(80);
    expect(progress.progressPct).toBe(50);
    expect(progress.remainingKg).toBe(4);
    expect(progress.reachedOn).toBeNull();
    // An entry before the goal was set (70 kg) never counts.
    expect(progress.milestones).toEqual([
      { pct: 25, weightKg: 82, reachedOn: '2026-10-20' },
      { pct: 50, weightKg: 80, reachedOn: '2026-11-15' },
      { pct: 75, weightKg: 78, reachedOn: null },
      { pct: 100, weightKg: 76, reachedOn: null },
    ]);
  });

  it('tracks a gain goal and caps progress at 100 %', () => {
    const progress = weightGoalProgress(
      { targetKg: 70, startKg: 65, startDate: '2026-10-01' },
      pts(['2026-10-01', 65], ['2026-12-01', 71]),
    );
    expect(progress.direction).toBe('gain');
    expect(progress.progressPct).toBe(100);
    expect(progress.remainingKg).toBe(0);
    expect(progress.reachedOn).toBe('2026-12-01');
  });

  it('never reports negative progress when moving the wrong way', () => {
    const progress = weightGoalProgress(goal, pts(['2026-10-05', 86]));
    expect(progress.progressPct).toBe(0);
    expect(progress.remainingKg).toBe(10); // from the current 86 kg
  });

  it('has no current weight before any entry after the start', () => {
    const progress = weightGoalProgress(goal, []);
    expect(progress.currentKg).toBeNull();
    expect(progress.progressPct).toBe(0);
  });
});

describe('weekStreaks', () => {
  it('counts the current run and the best run', () => {
    const trained = new Set(['2026-10-05', '2026-10-12', '2026-10-19', '2026-11-30', '2026-12-07']);
    // This week (Dec 14) has no workout yet, so the run ending last week is current.
    expect(weekStreaks(trained, '2026-12-14')).toEqual({ current: 2, best: 3 });
    expect(weekStreaks(new Set([...trained, '2026-12-14']), '2026-12-14')).toEqual({
      current: 3,
      best: 3,
    });
    expect(weekStreaks(new Set(), '2026-12-14')).toEqual({ current: 0, best: 0 });
  });
});

describe('bucketSessions', () => {
  it('sums sessions into the given buckets and ignores others', () => {
    const buckets = bucketSessions(
      [
        { localDate: '2026-12-07', volumeKg: 1000, sets: 10, durationSec: 3000 },
        { localDate: '2026-12-07', volumeKg: 500, sets: 5, durationSec: 1200 },
        { localDate: '2026-12-09', volumeKg: 250.04, sets: 3, durationSec: 900 },
        { localDate: '2026-11-01', volumeKg: 9999, sets: 99, durationSec: 9999 },
      ],
      ['2026-11-30', '2026-12-07'],
      mondayOf,
    );
    expect(buckets).toEqual([
      { start: '2026-11-30', sessions: 0, activeDays: 0, volumeKg: 0, sets: 0, durationSec: 0 },
      {
        start: '2026-12-07',
        sessions: 3,
        activeDays: 2,
        volumeKg: 1750,
        sets: 18,
        durationSec: 5100,
      },
    ]);
  });
});

describe('evaluateAchievements', () => {
  const none: AchievementFacts = {
    sessionDates: [],
    sessionVolumesKg: [],
    prDates: [],
    foodDays: [],
    weightDays: [],
    measurementDays: [],
    photoDates: [],
    goalReachedOn: null,
  };
  const byId = (facts: AchievementFacts) =>
    Object.fromEntries(evaluateAchievements(facts).map((a) => [a.id, a]));

  it('awards nothing without data, and shows progress from zero', () => {
    const all = evaluateAchievements(none);
    expect(all.length).toBeGreaterThan(15);
    expect(all.every((a) => !a.achieved && a.achievedOn === null)).toBe(true);
    expect(byId(none)['workouts-10']?.progress).toEqual({ current: 0, target: 10 });
  });

  it('dates each threshold by the entry that reached it', () => {
    const dates = Array.from({ length: 12 }, (_, i) =>
      new Date(Date.UTC(2026, 9, 5 + i * 7)).toISOString().slice(0, 10),
    );
    const a = byId({
      ...none,
      sessionDates: dates,
      sessionVolumesKg: dates.map(() => 1000),
      prDates: ['2026-10-12', '2026-10-19'],
      foodDays: ['2026-12-01'],
      goalReachedOn: '2026-12-02',
    });
    expect(a['first-workout']).toMatchObject({ achieved: true, achievedOn: dates[0] });
    expect(a['workouts-10']).toMatchObject({ achieved: true, achievedOn: dates[9] });
    expect(a['workouts-25']).toMatchObject({
      achieved: false,
      progress: { current: 12, target: 25 },
    });
    // 12 weekly sessions in a row.
    expect(a['streak-4']).toMatchObject({ achieved: true, achievedOn: dates[3] });
    expect(a['streak-12']).toMatchObject({ achieved: true });
    expect(a['streak-26']?.progress).toEqual({ current: 12, target: 26 });
    expect(a['volume-10t']).toMatchObject({ achieved: true, achievedOn: dates[9] });
    expect(a['volume-100t']?.progress).toEqual({ current: 12000, target: 100000 });
    expect(a['first-pr']).toMatchObject({ achieved: true, achievedOn: '2026-10-12' });
    expect(a['food-first']).toMatchObject({ achieved: true });
    expect(a['goal-reached']).toMatchObject({ achieved: true, achievedOn: '2026-12-02' });
  });

  it('breaks a streak on a missed week', () => {
    const a = byId({
      ...none,
      sessionDates: ['2026-10-05', '2026-10-12', '2026-10-19', '2026-11-02'],
      sessionVolumesKg: [0, 0, 0, 0],
    });
    expect(a['streak-4']).toMatchObject({ achieved: false, progress: { current: 3, target: 4 } });
  });
});

describe('progress request schemas', () => {
  it('accepts a measurement with at least one value', () => {
    expect(
      logMeasurementRequestSchema.safeParse({ localDate: '2026-12-20', weightKg: 80.4 }).success,
    ).toBe(true);
    expect(
      logMeasurementRequestSchema.safeParse({
        localDate: '2026-12-20',
        circumferencesCm: { waist: 84 },
      }).success,
    ).toBe(true);
    expect(logMeasurementRequestSchema.safeParse({ localDate: '2026-12-20' }).success).toBe(false);
    expect(
      logMeasurementRequestSchema.safeParse({ localDate: '2026-12-20', circumferencesCm: {} })
        .success,
    ).toBe(false);
    expect(replaceMeasurementRequestSchema.safeParse({}).success).toBe(false);
  });

  it('rejects implausible values', () => {
    const bad = [
      { localDate: '2026-12-20', weightKg: 10 },
      { localDate: '2026-12-20', weightKg: 900 },
      { localDate: '2026-12-20', bodyFatPct: 90 },
      { localDate: '2026-12-20', circumferencesCm: { arms: 2 } },
      { localDate: '2026-12-20', circumferencesCm: { chest: 400 } },
      { localDate: '20-12-2026', weightKg: 80 },
    ];
    for (const body of bad) expect(logMeasurementRequestSchema.safeParse(body).success).toBe(false);
  });

  it('validates goals, trend ranges and consents', () => {
    expect(setGoalsRequestSchema.safeParse({ weightKg: 75 }).success).toBe(true);
    expect(setGoalsRequestSchema.safeParse({ weightKg: null }).success).toBe(true);
    expect(setGoalsRequestSchema.safeParse({ weightKg: 5 }).success).toBe(false);
    expect(nutritionTrendQuerySchema.parse({})).toEqual({ days: 30 });
    expect(nutritionTrendQuerySchema.parse({ days: '7' })).toEqual({ days: 7 });
    expect(nutritionTrendQuerySchema.safeParse({ days: '365' }).success).toBe(false);
    expect(updateConsentsRequestSchema.safeParse({ storeBodyPhotos: true }).success).toBe(true);
    expect(updateConsentsRequestSchema.safeParse({ aiFoodPhotos: false }).success).toBe(true);
    expect(updateConsentsRequestSchema.safeParse({}).success).toBe(false);
  });

  it('accepts only JPEG progress photos with a thumbnail', () => {
    const data = 'A'.repeat(200);
    const ok = {
      pose: 'front',
      localDate: '2026-12-20',
      image: { mimeType: 'image/jpeg', data },
      thumbnail: { mimeType: 'image/jpeg', data },
    };
    expect(uploadProgressPhotoRequestSchema.safeParse(ok).success).toBe(true);
    expect(
      uploadProgressPhotoRequestSchema.safeParse({ ...ok, image: { mimeType: 'image/png', data } })
        .success,
    ).toBe(false);
    expect(uploadProgressPhotoRequestSchema.safeParse({ ...ok, pose: 'selfie' }).success).toBe(
      false,
    );
    expect(
      uploadProgressPhotoRequestSchema.safeParse({ ...ok, thumbnail: undefined }).success,
    ).toBe(false);
  });
});
