import type { HealthResponse } from '@fito/shared';
import { pingDatabase } from '@/server/db/client';
import { json, withHandler } from '@/server/http/handler';
import { API_VERSION } from '@/server/version';

export const dynamic = 'force-dynamic';

/**
 * Liveness probe plus a database ping. Unauthenticated, and deliberately free of internal
 * details: the database is reported only as ok / unavailable / not_configured.
 * The process is alive whenever this answers, so the status code is 200 in every case.
 */
export const GET = withHandler({}, async () => {
  const body: HealthResponse = {
    status: 'ok',
    service: 'fito-api',
    version: API_VERSION,
    time: new Date().toISOString(),
    database: await pingDatabase(),
  };
  return json(body);
});
