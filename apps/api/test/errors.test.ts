import { apiErrorBodySchema } from '@fito/shared';
import { describe, expect, it } from 'vitest';
import { GET as unknownRoute } from '@/app/api/[...path]/route';
import { AppError, errorResponse } from '@/server/http/errors';

describe('error responses', () => {
  it('maps AppError codes to HTTP status and the shared envelope', async () => {
    const res = errorResponse(
      new AppError('VALIDATION_ERROR', 'Bad input', [{ path: 'weightKg' }]),
      'req-1',
    );
    expect(res.status).toBe(400);
    expect(res.headers.get('x-request-id')).toBe('req-1');
    expect(apiErrorBodySchema.parse(await res.json())).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Bad input', details: [{ path: 'weightKg' }] },
      requestId: 'req-1',
    });
  });

  it('never leaks internal error messages', async () => {
    const res = errorResponse(new Error('connection string mongodb+srv://secret'), 'req-2');
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('secret');
    expect(JSON.parse(text).error.code).toBe('INTERNAL_ERROR');
  });

  it('returns a JSON 404 for unknown API routes', async () => {
    const res = unknownRoute();
    expect(res.status).toBe(404);
    expect(apiErrorBodySchema.parse(await res.json()).error.code).toBe('NOT_FOUND');
  });
});
