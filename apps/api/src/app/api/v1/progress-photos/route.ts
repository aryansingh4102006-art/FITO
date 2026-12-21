import {
  PROGRESS_PHOTO_LIMITS,
  progressPhotoListQuerySchema,
  uploadProgressPhotoRequestSchema,
} from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { listProgressPhotos, uploadProgressPhoto } from '@/server/modules/progress/photos';

export const dynamic = 'force-dynamic';

/** Both base64 images plus the JSON around them. */
const MAX_BODY_BYTES =
  PROGRESS_PHOTO_LIMITS.maxBase64Length + PROGRESS_PHOTO_LIMITS.thumbMaxBase64Length + 4 * 1024;

const PRIVATE = { 'Cache-Control': 'private, no-store' };

/** GET /api/v1/progress-photos?cursor=&pose=: your photo timeline (metadata only). */
export const GET = withHandler(
  { auth: requireUser, query: progressPhotoListQuerySchema },
  async ({ principal, query }) => {
    const { db } = await getAuthDeps();
    return json(await listProgressPhotos(db, new ObjectId(principal.userId), query), {
      headers: PRIVATE,
    });
  },
);

/**
 * POST /api/v1/progress-photos: store a private progress photo (encrypted). Needs the
 * storeBodyPhotos consent (403) and a configured encryption key (503).
 */
export const POST = withHandler(
  { auth: requireUser, body: uploadProgressPhotoRequestSchema, maxBodyBytes: MAX_BODY_BYTES },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    const photo = await uploadProgressPhoto(db, new ObjectId(principal.userId), body);
    log.info('progress photo stored', { pose: photo.pose });
    return json(photo, { status: 201, headers: PRIVATE });
  },
);
