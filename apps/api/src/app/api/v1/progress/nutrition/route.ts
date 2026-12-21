import { nutritionTrendQuerySchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { nutritionTrend } from '@/server/modules/progress/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/progress/nutrition?days=7|30|90: daily calories and macros against targets. */
export const GET = withHandler(
  { auth: requireUser, query: nutritionTrendQuerySchema },
  async ({ principal, query }) => {
    const { db } = await getAuthDeps();
    return json(await nutritionTrend(db, new ObjectId(principal.userId), query.days));
  },
);
