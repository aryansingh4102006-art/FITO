import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { recentFoods } from '@/server/modules/foods/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/foods/recents: recently and frequently logged foods, with their last portion. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await recentFoods(db, new ObjectId(principal.userId)));
});
