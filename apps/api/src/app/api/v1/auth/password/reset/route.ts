import { resetPasswordRequestSchema } from '@fito/shared';
import { withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { resetPassword } from '@/server/modules/auth/service';

/** POST /api/v1/auth/password/reset: set a new password with the emailed code. Signs out everywhere. */
export const POST = withHandler(
  { body: resetPasswordRequestSchema },
  async ({ req, body, log }) => {
    const deps = await getAuthDeps();
    await resetPassword(deps, body, { ip: clientIp(req, deps.trustProxy), log });
    return new Response(null, { status: 204 });
  },
);
