import { logoutRequestSchema } from '@fito/shared';
import { withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { logout } from '@/server/modules/auth/service';

/** POST /api/v1/auth/logout: revoke the session of the given refresh token. Always 204. */
export const POST = withHandler({ body: logoutRequestSchema }, async ({ req, body, log }) => {
  const deps = await getAuthDeps();
  await logout(deps, body.refreshToken, { ip: clientIp(req, deps.trustProxy), log });
  return new Response(null, { status: 204 });
});
