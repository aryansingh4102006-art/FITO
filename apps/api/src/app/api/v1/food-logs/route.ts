import { foodDayQuerySchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { getFoodDay } from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/food-logs?date=YYYY-MM-DD: the signed-in user's diary for one day. */
export const GET = withHandler(
  { auth: requireUser, query: foodDayQuerySchema },
  async ({ principal, query }) => {
    const { db } = await getAuthDeps();
    return json(await getFoodDay(db, new ObjectId(principal.userId), query.date));
  },
);
