import { verifyEmailRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { verifyEmail } from '@/server/modules/auth/service';

/** POST /api/v1/auth/verify-email: confirm the signed-in user's email with the emailed code. */
export const POST = withHandler(
  { auth: requireUser, body: verifyEmailRequestSchema },
  async ({ req, body, principal, log }) => {
    const deps = await getAuthDeps();
    const user = await verifyEmail(deps, new ObjectId(principal.userId), body.code, {
      ip: clientIp(req, deps.trustProxy),
      log,
    });
    return json({ user });
  },
);
