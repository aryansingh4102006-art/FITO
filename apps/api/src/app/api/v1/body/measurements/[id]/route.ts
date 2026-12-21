import { replaceMeasurementRequestSchema } from '@fito/shared';
import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { deleteMeasurement, replaceMeasurement } from '@/server/modules/body/service';
import { parseObjectId } from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';

const params = z.object({ id: z.string() });

/** PUT /api/v1/body/measurements/:id: replace one of your entries' values. */
export const PUT = withHandler(
  { auth: requireUser, params, body: replaceMeasurementRequestSchema },
  async ({ principal, params, body }) => {
    const { db } = await getAuthDeps();
    return json(
      await replaceMeasurement(
        db,
        new ObjectId(principal.userId),
        parseObjectId(params.id, 'Entry'),
        body,
      ),
    );
  },
);

/** DELETE /api/v1/body/measurements/:id. */
export const DELETE = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  await deleteMeasurement(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Entry'));
  return json({ deleted: true });
});
