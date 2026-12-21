import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { parseObjectId } from '@/server/modules/nutrition/service';
import { activatePlan } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

/** POST /api/v1/workout-plans/:id/activate: make this the active plan. */
export const POST = withHandler(
  { auth: requireUser, params: z.object({ id: z.string() }) },
  async ({ principal, params }) => {
    const { db } = await getAuthDeps();
    return json(
      await activatePlan(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Plan')),
    );
  },
);
