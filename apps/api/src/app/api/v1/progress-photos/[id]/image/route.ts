import { progressPhotoImageQuerySchema } from '@fito/shared';
import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { parseObjectId } from '@/server/modules/nutrition/service';
import { getProgressPhotoImage } from '@/server/modules/progress/photos';

export const dynamic = 'force-dynamic';

const params = z.object({ id: z.string() });

/**
 * GET /api/v1/progress-photos/:id/image?variant=thumb|full: the decrypted image, to its owner
 * only. Never cached by the client, any proxy or the CDN.
 */
export const GET = withHandler(
  { auth: requireUser, params, query: progressPhotoImageQuerySchema },
  async ({ principal, params, query }) => {
    const { db } = await getAuthDeps();
    const image = await getProgressPhotoImage(
      db,
      new ObjectId(principal.userId),
      parseObjectId(params.id, 'Photo'),
      query.variant,
    );
    return json(image, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);
