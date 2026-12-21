import { savePlanRequestSchema } from '@fito/shared';
import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { parseObjectId } from '@/server/modules/nutrition/service';
import { deletePlan, getPlan, updatePlan } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

const params = z.object({ id: z.string() });

/** GET /api/v1/workout-plans/:id */
export const GET = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  return json(await getPlan(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Plan')));
});

/** PUT /api/v1/workout-plans/:id: replace the plan's name, split and days. */
export const PUT = withHandler(
  { auth: requireUser, params, body: savePlanRequestSchema },
  async ({ principal, params, body }) => {
    const { db } = await getAuthDeps();
    return json(
      await updatePlan(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Plan'), body),
    );
  },
);

/** DELETE /api/v1/workout-plans/:id: archive the plan (logged workouts are kept). */
export const DELETE = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  await deletePlan(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Plan'));
  return json({ deleted: true });
});
