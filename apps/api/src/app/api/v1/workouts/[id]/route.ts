import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { parseObjectId } from '@/server/modules/nutrition/service';
import { deleteWorkout, getWorkout } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

const params = z.object({ id: z.string() });

/** GET /api/v1/workouts/:id: one workout with every set. */
export const GET = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  return json(
    await getWorkout(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Workout')),
  );
});

/** DELETE /api/v1/workouts/:id: remove a workout; records are rebuilt without it. */
export const DELETE = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  await deleteWorkout(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Workout'));
  return json({ deleted: true });
});
