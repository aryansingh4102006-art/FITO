import { savePlanRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { createPlan, listPlans } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/workout-plans: the user's plans, the active one first. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await listPlans(db, new ObjectId(principal.userId)));
});

/** POST /api/v1/workout-plans: create a plan (the first one becomes active). */
export const POST = withHandler(
  { auth: requireUser, body: savePlanRequestSchema },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    const plan = await createPlan(db, new ObjectId(principal.userId), body);
    log.info('workout plan created', { split: body.split, days: body.days.length });
    return json(plan, { status: 201 });
  },
);
