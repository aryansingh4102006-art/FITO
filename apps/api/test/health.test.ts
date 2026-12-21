import { healthResponseSchema } from '@fito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET } from '@/app/api/v1/health/route';
import pkg from '../package.json';
import { startMemoryMongo, useServerEnv } from './helpers/env';

const request = () => new Request('http://localhost/api/v1/health');

let mongo: Awaited<ReturnType<typeof startMemoryMongo>>;
beforeAll(async () => {
  mongo = await startMemoryMongo();
}, 120_000);
afterAll(async () => {
  await mongo.stop();
  await useServerEnv({});
});

describe('GET /api/v1/health', () => {
  it('returns a response that satisfies the shared contract', async () => {
    await useServerEnv({ MONGODB_URI: mongo.uri });
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);

    const body = healthResponseSchema.parse(await res.json());
    expect(body.version).toBe(pkg.version);
    expect(Date.parse(body.time)).not.toBeNaN();
    expect(body.database).toBe('ok');
  });

  it('stays live and says not_configured when no database is set', async () => {
    await useServerEnv({});
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(healthResponseSchema.parse(await res.json()).database).toBe('not_configured');
  });

  it('reports an unreachable database as unavailable without leaking the reason', async () => {
    await useServerEnv({ MONGODB_URI: 'mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=500' });
    const res = await GET(request());
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(healthResponseSchema.parse(JSON.parse(text)).database).toBe('unavailable');
    expect(text).not.toContain('127.0.0.1');
    expect(Object.keys(JSON.parse(text)).sort()).toEqual([
      'database',
      'service',
      'status',
      'time',
      'version',
    ]);
  }, 10_000);
});
