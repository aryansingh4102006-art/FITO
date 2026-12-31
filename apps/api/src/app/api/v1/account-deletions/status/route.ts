import { deletionStatusRequestSchema, type DeletionStatusResponse } from '@fito/shared';
import { json, withHandler } from '@/server/http/handler';
import { clientIp } from '@/server/http/rate-limit';
import { deletionStatus } from '@/server/modules/account/receipts';
import { getAuthDeps } from '@/server/modules/auth/deps';

export const dynamic = 'force-dynamic';

/**
 * POST /api/v1/account-deletions/status: how the deletion sent with this receipt turned out
 * (`deleted`, `pending` or `not_found`). Public, because the account's sessions end as soon as its
 * deletion starts. The receipt travels in the body, never the URL, so it stays out of access logs.
 */
export const POST = withHandler({ body: deletionStatusRequestSchema }, async ({ req, body }) => {
  const { db, trustProxy } = await getAuthDeps();
  const status = await deletionStatus(db, body.receipt, { ip: clientIp(req, trustProxy) });
  const response: DeletionStatusResponse = { status };
  return json(response, { headers: { 'cache-control': 'private, no-store' } });
});
