import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { strengthProgress } from '@/server/modules/progress/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/progress/strength: every logged exercise with its records and trend. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await strengthProgress(db, new ObjectId(principal.userId)));
});
