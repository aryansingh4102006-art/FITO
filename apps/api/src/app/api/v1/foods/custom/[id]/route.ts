import { customFoodRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { customFoodId, deleteCustomFood, updateCustomFood } from '@/server/modules/foods/service';

export const dynamic = 'force-dynamic';

const params = z.object({ id: z.string() });

/** PUT /api/v1/foods/custom/:id: replace one of the user's foods. Other users' ids are 404. */
export const PUT = withHandler(
  { auth: requireUser, params, body: customFoodRequestSchema },
  async ({ principal, params, body }) => {
    const { db } = await getAuthDeps();
    return json(
      await updateCustomFood(db, new ObjectId(principal.userId), customFoodId(params.id), body),
    );
  },
);

/** DELETE /api/v1/foods/custom/:id: delete one of the user's foods. Logged entries are kept. */
export const DELETE = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  await deleteCustomFood(db, new ObjectId(principal.userId), customFoodId(params.id));
  return new Response(null, { status: 204 });
});
