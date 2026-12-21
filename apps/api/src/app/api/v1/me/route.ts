import { updateMeRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { getMe, updateMe } from '@/server/modules/me/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/me: the signed-in user, their profile, preferences, consents and active targets. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await getMe(db, new ObjectId(principal.userId)));
});

/**
 * PATCH /api/v1/me: save onboarding answers and preferences for the signed-in user only. The
 * user is always the one in the access token; the body cannot name another account.
 */
export const PATCH = withHandler(
  { auth: requireUser, body: updateMeRequestSchema },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    const me = await updateMe(db, new ObjectId(principal.userId), body);
    // No body values in the log: they are health information.
    log.info('profile updated', { sections: Object.keys(body) });
    return json(me);
  },
);
