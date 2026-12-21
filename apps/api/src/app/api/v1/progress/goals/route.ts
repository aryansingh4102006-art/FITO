import { setGoalsRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { getGoals, setGoals } from '@/server/modules/body/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/progress/goals: the weight goal with its progress and milestones. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await getGoals(db, new ObjectId(principal.userId)));
});

/** PUT /api/v1/progress/goals: set (from the latest weight) or clear the weight goal. */
export const PUT = withHandler(
  { auth: requireUser, body: setGoalsRequestSchema },
  async ({ principal, body }) => {
    const { db } = await getAuthDeps();
    return json(await setGoals(db, new ObjectId(principal.userId), body));
  },
);
