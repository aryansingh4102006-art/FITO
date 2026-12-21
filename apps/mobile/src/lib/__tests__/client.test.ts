import { userResponseSchema } from '@fito/shared';
import { ApiClientError, apiRequest, getHealth } from '@/lib/api/client';

const BASE = 'http://api.test';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('API client', () => {
  it('returns a validated health payload', async () => {
    const body = {
      status: 'ok',
      service: 'fito-api',
      version: '0.1.0',
      time: '2026-12-19T00:00:00.000Z',
      database: 'ok',
    };
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(body));
    await expect(getHealth({ baseUrl: BASE, fetchImpl })).resolves.toEqual(body);
    expect(fetchImpl).toHaveBeenCalledWith(
      `${BASE}/api/v1/health`,
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('rejects payloads that do not match the contract', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(jsonResponse({ status: 'ok', service: 'imposter' }));
    await expect(getHealth({ baseUrl: BASE, fetchImpl })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('surfaces the server error envelope', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(
        jsonResponse(
          { error: { code: 'RATE_LIMITED', message: 'Slow down' }, requestId: 'r-9' },
          429,
        ),
      );
    await expect(getHealth({ baseUrl: BASE, fetchImpl })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
      requestId: 'r-9',
    });
  });

  it('maps network failures and missing configuration to typed errors', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(getHealth({ baseUrl: BASE, fetchImpl })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    await expect(getHealth({ baseUrl: null, fetchImpl })).rejects.toBeInstanceOf(ApiClientError);
    await expect(getHealth({ baseUrl: null, fetchImpl })).rejects.toMatchObject({
      code: 'NOT_CONFIGURED',
    });
  });

  it('sends JSON bodies and the bearer token, and validates the response', async () => {
    const user = {
      id: '6751f0a1b2c3d4e5f6a7b8c9',
      email: 'ada@example.com',
      emailVerified: true,
      onboardingCompleted: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse({ user }));
    await expect(
      apiRequest({
        method: 'POST',
        path: '/api/v1/auth/verify-email',
        body: { code: '123456' },
        schema: userResponseSchema,
        accessToken: 'access-1',
        baseUrl: BASE,
        fetchImpl,
      }),
    ).resolves.toEqual({ user });
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(JSON.stringify({ code: '123456' }));
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer access-1',
      'Content-Type': 'application/json',
    });
  });

  it('omits the Authorization header without a token', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    await apiRequest({ method: 'POST', path: '/x', schema: null, baseUrl: BASE, fetchImpl });
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(init.headers).not.toHaveProperty('Authorization');
    expect(init.headers).not.toHaveProperty('Content-Type');
  });

  it('accepts 204 No Content when no schema is expected', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    await expect(
      apiRequest({
        method: 'POST',
        path: '/api/v1/auth/logout',
        body: {},
        schema: null,
        baseUrl: BASE,
        fetchImpl,
      }),
    ).resolves.toBeUndefined();
  });

  it('exposes Retry-After and validation details from error responses', async () => {
    const limited = new Response(
      JSON.stringify({
        error: { code: 'RATE_LIMITED', message: 'Too many attempts.' },
        requestId: 'r-1',
      }),
      { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '120' } },
    );
    const error = await apiRequest({
      method: 'POST',
      path: '/api/v1/auth/login',
      body: {},
      schema: null,
      baseUrl: BASE,
      fetchImpl: jest.fn().mockResolvedValue(limited),
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: 120 });
    expect((error as ApiClientError).isConnectivity).toBe(false);

    const details = [{ path: 'body.email', message: 'Enter a valid email address.' }];
    const invalid = jsonResponse(
      {
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request.', details },
        requestId: 'r-2',
      },
      400,
    );
    await expect(
      apiRequest({
        method: 'POST',
        path: '/api/v1/auth/register',
        body: {},
        schema: null,
        baseUrl: BASE,
        fetchImpl: jest.fn().mockResolvedValue(invalid),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', details });
  });

  it('classifies connectivity failures', () => {
    expect(new ApiClientError('NETWORK_ERROR', 'x').isConnectivity).toBe(true);
    expect(new ApiClientError('TIMEOUT', 'x').isConnectivity).toBe(true);
    expect(new ApiClientError('UNAUTHENTICATED', 'x').isConnectivity).toBe(false);
  });
});
