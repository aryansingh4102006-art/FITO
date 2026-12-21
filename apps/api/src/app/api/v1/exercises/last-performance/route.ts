import { lastPerformanceQuerySchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { lastPerformance } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/exercises/last-performance?ids=a,b: the sets from the last time of each. */
export const GET = withHandler(
  { auth: requireUser, query: lastPerformanceQuerySchema },
  async ({ principal, query }) => {
    const { db } = await getAuthDeps();
    return json(await lastPerformance(db, new ObjectId(principal.userId), query.ids));
  },
);
