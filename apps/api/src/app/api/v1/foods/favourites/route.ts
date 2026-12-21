import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { listFavourites } from '@/server/modules/foods/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/foods/favourites: the user's favourite foods, newest first. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await listFavourites(db, new ObjectId(principal.userId)));
});
