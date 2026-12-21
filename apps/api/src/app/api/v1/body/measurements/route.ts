import { logMeasurementRequestSchema, measurementHistoryQuerySchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { listMeasurements, logMeasurement } from '@/server/modules/body/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/body/measurements?cursor=: weight and measurement entries, newest day first. */
export const GET = withHandler(
  { auth: requireUser, query: measurementHistoryQuerySchema },
  async ({ principal, query }) => {
    const { db } = await getAuthDeps();
    return json(await listMeasurements(db, new ObjectId(principal.userId), query.cursor));
  },
);

/** POST /api/v1/body/measurements: log values for a day (merged into that day's entry). */
export const POST = withHandler(
  { auth: requireUser, body: logMeasurementRequestSchema },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    const entry = await logMeasurement(db, new ObjectId(principal.userId), body);
    // Which kinds of value were sent, never the values: they are health data.
    log.info('measurement logged', {
      weight: body.weightKg !== undefined,
      bodyFat: body.bodyFatPct !== undefined,
      sites: Object.keys(body.circumferencesCm ?? {}).length,
    });
    return json(entry, { status: 201 });
  },
);
