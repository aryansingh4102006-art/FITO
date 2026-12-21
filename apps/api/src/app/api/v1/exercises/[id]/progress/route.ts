import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { exerciseProgress } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/exercises/:id/progress: the user's records and recent sessions for an exercise. */
export const GET = withHandler(
  { auth: requireUser, params: z.object({ id: z.string().max(60) }) },
  async ({ principal, params }) => {
    const { db } = await getAuthDeps();
    return json(await exerciseProgress(db, new ObjectId(principal.userId), params.id));
  },
);
