import { updateConsentsRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { updateConsents } from '@/server/modules/me/service';

export const dynamic = 'force-dynamic';

/** PUT /api/v1/me/consents: grant or withdraw the signed-in user's optional consents. */
export const PUT = withHandler(
  { auth: requireUser, body: updateConsentsRequestSchema },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    const me = await updateConsents(db, new ObjectId(principal.userId), body);
    log.info('consents updated', {
      aiFoodPhotos: body.aiFoodPhotos,
      aiBodyPhotos: body.aiBodyPhotos,
      storeBodyPhotos: body.storeBodyPhotos,
    });
    return json(me);
  },
);
