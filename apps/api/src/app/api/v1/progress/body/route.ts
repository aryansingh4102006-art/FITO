import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { bodyProgress } from '@/server/modules/body/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/progress/body: two years of weight, body fat and measurements, plus the goal. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await bodyProgress(db, new ObjectId(principal.userId)));
});
