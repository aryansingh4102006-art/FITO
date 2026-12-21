import { forgotPasswordRequestSchema, type AcceptedResponse } from '@fito/shared';
import { json, withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { forgotPassword } from '@/server/modules/auth/service';

/**
 * POST /api/v1/auth/password/forgot: email a reset code if the account exists.
 * The answer is the same either way, so it cannot be used to discover accounts.
 */
export const POST = withHandler(
  { body: forgotPasswordRequestSchema },
  async ({ req, body, log }) => {
    const deps = await getAuthDeps();
    await forgotPassword(deps, body, { ip: clientIp(req, deps.trustProxy), log });
    return json({ status: 'accepted' } satisfies AcceptedResponse, { status: 202 });
  },
);
