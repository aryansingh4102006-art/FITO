import { updateFoodEntryRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import {
  deleteFoodEntry,
  parseObjectId,
  updateFoodEntry,
} from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';

/** PATCH /api/v1/food-logs/entries/:id: change the quantity or meal; returns its day. */
export const PATCH = withHandler(
  { auth: requireUser, params: z.object({ id: z.string() }), body: updateFoodEntryRequestSchema },
  async ({ principal, params, body }) => {
    const { db } = await getAuthDeps();
    return json(
      await updateFoodEntry(
        db,
        new ObjectId(principal.userId),
        parseObjectId(params.id, 'Entry'),
        body,
      ),
    );
  },
);

/** DELETE /api/v1/food-logs/entries/:id: remove one of the user's entries; returns its day. */
export const DELETE = withHandler(
  { auth: requireUser, params: z.object({ id: z.string() }) },
  async ({ principal, params }) => {
    const { db } = await getAuthDeps();
    return json(
      await deleteFoodEntry(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Entry')),
    );
  },
);
