import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { trainingProgress } from '@/server/modules/progress/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/progress/training: frequency, volume, consistency and muscle focus. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await trainingProgress(db, new ObjectId(principal.userId)));
});
