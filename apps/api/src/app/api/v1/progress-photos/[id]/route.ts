import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { parseObjectId } from '@/server/modules/nutrition/service';
import { deleteProgressPhoto } from '@/server/modules/progress/photos';

export const dynamic = 'force-dynamic';

const params = z.object({ id: z.string() });

/** DELETE /api/v1/progress-photos/:id: delete the photo and its stored images. */
export const DELETE = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  await deleteProgressPhoto(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Photo'));
  return json({ deleted: true });
});
