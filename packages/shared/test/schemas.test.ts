import { describe, expect, it } from 'vitest';
import { apiErrorBodySchema, dashboardSummarySchema, healthResponseSchema } from '../src';

describe('API contracts', () => {
  it('accepts a valid health response and rejects a wrong service name', () => {
    const ok = {
      status: 'ok',
      service: 'fito-api',
      version: '0.1.0',
      time: '2026-12-19T00:00:00.000Z',
      database: 'ok',
    };
    expect(healthResponseSchema.safeParse(ok).success).toBe(true);
    expect(healthResponseSchema.safeParse({ ...ok, service: 'other' }).success).toBe(false);
  });

  it('requires a known database status in the health response', () => {
    const base = {
      status: 'ok',
      service: 'fito-api',
      version: '0.1.0',
      time: '2026-12-19T00:00:00.000Z',
    };
    for (const database of ['ok', 'unavailable', 'not_configured']) {
      expect(healthResponseSchema.safeParse({ ...base, database }).success).toBe(true);
    }
    expect(healthResponseSchema.safeParse(base).success).toBe(false);
    expect(
      healthResponseSchema.safeParse({ ...base, database: 'mongodb://10.0.0.1' }).success,
    ).toBe(false);
  });

  it('includes PAYLOAD_TOO_LARGE in the error codes', () => {
    expect(
      apiErrorBodySchema.safeParse({
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'Too big' },
        requestId: 'r1',
      }).success,
    ).toBe(true);
  });

  it('validates the error envelope', () => {
    expect(
      apiErrorBodySchema.safeParse({ error: { code: 'NOT_FOUND', message: 'x' }, requestId: 'r1' })
        .success,
    ).toBe(true);
    expect(
      apiErrorBodySchema.safeParse({ error: { code: 'TEAPOT', message: 'x' }, requestId: 'r1' })
        .success,
    ).toBe(false);
  });

  it('requires exactly seven days in the dashboard week strip', () => {
    const day = { localDate: '2026-12-14', trained: true };
    const summary = {
      localDate: '2026-12-19',
      nutrition: {
        targetKcal: 2500,
        consumedKcal: 0,
        protein: { consumedG: 0, targetG: 160 },
        carbs: { consumedG: 0, targetG: 300 },
        fat: { consumedG: 0, targetG: 70 },
      },
      todayWorkout: null,
      week: Array.from({ length: 7 }, () => day),
      streakDays: 0,
      bodyWeight: null,
      weeklyVolumeKg: 0,
      personalRecords: [],
    };
    expect(dashboardSummarySchema.safeParse(summary).success).toBe(true);
    expect(dashboardSummarySchema.safeParse({ ...summary, week: [day] }).success).toBe(false);
  });
});
