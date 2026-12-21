import { saveBodyScanRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { saveBodyScan } from '@/server/modules/body-scan/service';
import { parseObjectId } from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';

/** POST /api/v1/scans/body/:id/save: keep a result in your private history. */
export const POST = withHandler(
  { auth: requireUser, params: z.object({ id: z.string() }), body: saveBodyScanRequestSchema },
  async ({ principal, params, body, log }) => {
    const { db } = await getAuthDeps();
    const scan = await saveBodyScan(
      db,
      new ObjectId(principal.userId),
      parseObjectId(params.id, 'Scan'),
      body,
    );
    log.info('body scan saved', { photoCount: scan.photoIds.length });
    return json(scan, { headers: { 'cache-control': 'private, no-store' } });
  },
);
