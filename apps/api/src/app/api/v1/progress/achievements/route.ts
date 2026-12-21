import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { achievements } from '@/server/modules/progress/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/progress/achievements: achievements, records and recent PRs. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await achievements(db, new ObjectId(principal.userId)));
});
