import { refreshRequestSchema } from '@fito/shared';
import { json, withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { refresh } from '@/server/modules/auth/service';

/** POST /api/v1/auth/refresh: rotate the refresh token. Reusing an old token ends the session. */
export const POST = withHandler({ body: refreshRequestSchema }, async ({ req, body, log }) => {
  const deps = await getAuthDeps();
  return json(await refresh(deps, body.refreshToken, { ip: clientIp(req, deps.trustProxy), log }));
});
