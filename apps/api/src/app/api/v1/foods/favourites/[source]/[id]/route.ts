import { favouriteParamsSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { addFavourite, removeFavourite } from '@/server/modules/foods/service';

export const dynamic = 'force-dynamic';

/** PUT /api/v1/foods/favourites/:source/:id: favourite a food (idempotent); returns the list. */
export const PUT = withHandler(
  { auth: requireUser, params: favouriteParamsSchema },
  async ({ principal, params }) => {
    const { db } = await getAuthDeps();
    return json(await addFavourite(db, new ObjectId(principal.userId), params));
  },
);

/** DELETE /api/v1/foods/favourites/:source/:id: remove a favourite (idempotent). */
export const DELETE = withHandler(
  { auth: requireUser, params: favouriteParamsSchema },
  async ({ principal, params }) => {
    const { db } = await getAuthDeps();
    return json(await removeFavourite(db, new ObjectId(principal.userId), params));
  },
);
