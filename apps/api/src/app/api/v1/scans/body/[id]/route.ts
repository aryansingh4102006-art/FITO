import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { deleteBodyScan, getBodyScan } from '@/server/modules/body-scan/service';
import { parseObjectId } from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';

const params = z.object({ id: z.string() });
const PRIVATE = { 'cache-control': 'private, no-store' };

/** GET /api/v1/scans/body/:id: one of your body scans. */
export const GET = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  const scan = await getBodyScan(
    db,
    new ObjectId(principal.userId),
    parseObjectId(params.id, 'Scan'),
  );
  return json(scan, { headers: PRIVATE });
});

/** DELETE /api/v1/scans/body/:id: delete the result (kept progress photos stay in the timeline). */
export const DELETE = withHandler({ auth: requireUser, params }, async ({ principal, params }) => {
  const { db } = await getAuthDeps();
  await deleteBodyScan(db, new ObjectId(principal.userId), parseObjectId(params.id, 'Scan'));
  return json({ deleted: true });
});
