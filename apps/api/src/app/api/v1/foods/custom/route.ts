import { customFoodRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { createCustomFood, listCustomFoods } from '@/server/modules/foods/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/foods/custom: the signed-in user's own foods. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await listCustomFoods(db, new ObjectId(principal.userId)));
});

/** POST /api/v1/foods/custom: create a food from label values per 100 g. */
export const POST = withHandler(
  { auth: requireUser, body: customFoodRequestSchema },
  async ({ principal, body }) => {
    const { db } = await getAuthDeps();
    return json(await createCustomFood(db, new ObjectId(principal.userId), body), {
      status: 201,
    });
  },
);
