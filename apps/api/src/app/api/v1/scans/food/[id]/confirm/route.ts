import { confirmFoodScanRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { confirmFoodScan, parseObjectId } from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';

/** POST /api/v1/scans/food/:id/confirm: save the reviewed items of a scan to the diary. */
export const POST = withHandler(
  {
    auth: requireUser,
    params: z.object({ id: z.string() }),
    body: confirmFoodScanRequestSchema,
  },
  async ({ principal, params, body, log }) => {
    const { db } = await getAuthDeps();
    const day = await confirmFoodScan(
      db,
      new ObjectId(principal.userId),
      parseObjectId(params.id, 'Scan'),
      body,
    );
    log.info('food scan confirmed', { itemCount: body.items.length, meal: body.meal });
    return json(day, { status: 201 });
  },
);
