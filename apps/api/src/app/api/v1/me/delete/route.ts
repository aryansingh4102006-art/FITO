import { deleteAccountRequestSchema, type DeleteAccountResponse } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { deleteAccount } from '@/server/modules/account/service';
import { getAuthDeps } from '@/server/modules/auth/deps';

export const dynamic = 'force-dynamic';

/**
 * POST /api/v1/me/delete: permanently deletes the signed-in account and all of its data, after
 * checking the password again. 200 `{ deleted: true }` only once nothing of the account is left;
 * 403 for a wrong password (the session stays valid); 503 if the deletion could not finish (the
 * account stays locked and is finished later). Always the caller's own account: the body cannot
 * name another one.
 */
export const POST = withHandler(
  { auth: requireUser, body: deleteAccountRequestSchema },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    await deleteAccount(db, new ObjectId(principal.userId), body, log);
    const response: DeleteAccountResponse = { deleted: true };
    return json(response, { headers: { 'cache-control': 'private, no-store' } });
  },
);
