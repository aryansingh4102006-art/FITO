import { apiErrorBodySchema } from '@fito/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '@/server/http/errors';
import { json, withHandler, type Authenticator } from '@/server/http/handler';
import { createLogger, setLogger, type LogRecord } from '@/server/log/logger';

const URL_BASE = 'http://localhost/api/v1/test';

let logs: LogRecord[];
beforeEach(() => {
  logs = [];
  setLogger(createLogger({ level: 'debug', sink: (r) => logs.push(r) }));
});
afterEach(() => setLogger(undefined));

function post(body: string, headers: Record<string, string> = {}): Request {
  return new Request(URL_BASE, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}

async function errorOf(res: Response) {
  return apiErrorBodySchema.parse(await res.json());
}

const measurement = z.object({
  weightKg: z.number().min(20).max(400),
  note: z.string().max(10).optional(),
});

describe('withHandler', () => {
  it('passes parsed input to the handler and sets the request id and cache headers', async () => {
    const route = withHandler({ body: measurement }, ({ body, requestId }) =>
      json({ received: body, requestId }, { status: 201 }),
    );
    const res = await route(post(JSON.stringify({ weightKg: 82.5 })));

    expect(res.status).toBe(201);
    const requestId = res.headers.get('x-request-id');
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ received: { weightKg: 82.5 }, requestId });
  });

  it('strips unknown fields, so a client cannot smuggle in a userId', async () => {
    const route = withHandler({ body: measurement }, ({ body }) => json(body));
    const res = await route(
      post(JSON.stringify({ weightKg: 80, userId: 'someone-else', admin: true })),
    );
    expect(await res.json()).toEqual({ weightKg: 80 });
  });

  it('returns VALIDATION_ERROR with a field path for each failed rule', async () => {
    const route = withHandler({ body: measurement }, () => json({}));
    const res = await route(post(JSON.stringify({ weightKg: 5, note: 'far too long here' })));

    expect(res.status).toBe(400);
    const body = await errorOf(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.requestId).toBe(res.headers.get('x-request-id'));
    expect(body.error.details?.map((d) => (d as { path: string }).path)).toEqual([
      'body.weightKg',
      'body.note',
    ]);
  });

  it.each([
    ['invalid JSON', post('{"weightKg": '), 'not valid JSON'],
    ['an empty body', post(''), 'empty'],
    [
      'a non-JSON content type',
      new Request(URL_BASE, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: '{}',
      }),
      'application/json',
    ],
  ])('rejects %s', async (_label, req, message) => {
    const route = withHandler({ body: measurement }, () => json({}));
    const res = await route(req);
    expect(res.status).toBe(400);
    expect((await errorOf(res)).error.message).toContain(message);
  });

  it('rejects bodies over the size limit, whatever Content-Length claims', async () => {
    const route = withHandler({ body: z.object({ note: z.string() }), maxBodyBytes: 32 }, () =>
      json({}),
    );
    const big = JSON.stringify({ note: 'x'.repeat(100) });

    const declared = await route(post(big, { 'content-length': String(big.length) }));
    expect(declared.status).toBe(413);
    expect((await errorOf(declared)).error.code).toBe('PAYLOAD_TOO_LARGE');

    const understated = await route(post(big, { 'content-length': '10' }));
    expect(understated.status).toBe(413);
  });

  it('parses query strings, including repeated keys, and route params', async () => {
    const route = withHandler(
      {
        query: z.object({
          limit: z.coerce.number().int().max(50).default(20),
          muscle: z.array(z.string()),
        }),
        params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }),
      },
      ({ query, params }) => json({ query, params }),
    );
    const id = '0123456789abcdef01234567';
    const res = await route(new Request(`${URL_BASE}?muscle=chest&muscle=back&extra=1`), {
      params: Promise.resolve({ id }),
    });
    expect(await res.json()).toEqual({
      query: { limit: 20, muscle: ['chest', 'back'] },
      params: { id },
    });

    const bad = await route(new Request(`${URL_BASE}?limit=500&muscle=a&muscle=b`), {
      params: Promise.resolve({ id: 'nope' }),
    });
    expect(bad.status).toBe(400);
    const paths = (await errorOf(bad)).error.details?.map((d) => (d as { path: string }).path);
    expect(paths).toEqual(['params.id']);
  });

  describe('auth hook', () => {
    const authenticate: Authenticator = async (req) => {
      if (req.headers.get('authorization') !== 'Bearer good') {
        throw new AppError('UNAUTHENTICATED', 'Sign in to continue.');
      }
      return { userId: 'user-a', sessionId: 'session-1' };
    };

    it('gives the handler the principal from the authenticator', async () => {
      const route = withHandler({ auth: authenticate }, ({ principal }) =>
        json({ userId: principal.userId }),
      );
      const res = await route(new Request(URL_BASE, { headers: { authorization: 'Bearer good' } }));
      expect(await res.json()).toEqual({ userId: 'user-a' });
    });

    it('rejects an unauthenticated caller before validating input', async () => {
      let called = false;
      const route = withHandler({ auth: authenticate, body: measurement }, () => {
        called = true;
        return json({});
      });
      // Invalid body too: the caller must get 401, not details about the body's shape.
      const res = await route(post('{"weightKg": "heavy"}'));
      expect(res.status).toBe(401);
      expect((await errorOf(res)).error.code).toBe('UNAUTHENTICATED');
      expect(called).toBe(false);
    });
  });

  it('turns unexpected errors into INTERNAL_ERROR without leaking them, and logs them', async () => {
    const route = withHandler({}, () => {
      throw new Error('E11000 duplicate key mongodb+srv://admin:pw@cluster/fito');
    });
    const res = await route(new Request(URL_BASE));

    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('E11000');
    expect(text).not.toContain('admin:pw');
    expect(JSON.parse(text).error.code).toBe('INTERNAL_ERROR');

    const errorLog = logs.find((r) => r.level === 'error');
    expect(errorLog).toMatchObject({
      requestId: res.headers.get('x-request-id'),
      path: '/api/v1/test',
    });
    expect(JSON.stringify(errorLog)).not.toContain('admin:pw');
  });

  it('writes one access log line per request without query strings or bodies', async () => {
    const route = withHandler({ body: measurement }, () => json({}));
    const req = new Request(`${URL_BASE}?q=chicken`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ weightKg: 91.37 }),
    });
    const res = await route(req);

    const access = logs.filter((r) => r.msg === 'request');
    expect(access).toHaveLength(1);
    expect(access[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/test',
      status: 200,
      requestId: res.headers.get('x-request-id'),
    });
    expect(typeof access[0]!.durationMs).toBe('number');
    const text = JSON.stringify(logs);
    expect(text).not.toContain('chicken');
    expect(text).not.toContain('91.37');
  });
});
