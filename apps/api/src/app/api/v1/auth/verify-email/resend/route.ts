import type { AcceptedResponse } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { resendVerification } from '@/server/modules/auth/service';

/** POST /api/v1/auth/verify-email/resend: email a new verification code. */
export const POST = withHandler({ auth: requireUser }, async ({ req, principal, log }) => {
  const deps = await getAuthDeps();
  await resendVerification(deps, new ObjectId(principal.userId), {
    ip: clientIp(req, deps.trustProxy),
    log,
  });
  return json({ status: 'accepted' } satisfies AcceptedResponse, { status: 202 });
});
