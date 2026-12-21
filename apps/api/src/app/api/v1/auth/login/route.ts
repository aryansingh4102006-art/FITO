import { loginRequestSchema } from '@fito/shared';
import { json, withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { login } from '@/server/modules/auth/service';

/** POST /api/v1/auth/login: exchange email + password for an access and refresh token. */
export const POST = withHandler({ body: loginRequestSchema }, async ({ req, body, log }) => {
  const deps = await getAuthDeps();
  return json(await login(deps, body, { ip: clientIp(req, deps.trustProxy), log }));
});
