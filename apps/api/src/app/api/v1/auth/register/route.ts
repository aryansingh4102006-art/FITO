import { registerRequestSchema } from '@fito/shared';
import { json, withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { register } from '@/server/modules/auth/service';

/** POST /api/v1/auth/register: create an email + password account and sign in. */
export const POST = withHandler({ body: registerRequestSchema }, async ({ req, body, log }) => {
  const deps = await getAuthDeps();
  const session = await register(deps, body, { ip: clientIp(req, deps.trustProxy), log });
  return json(session, { status: 201 });
});
