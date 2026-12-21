import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { trainingSummary } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/training/summary: this week's activity, the next plan day and recent PRs. */
export const GET = withHandler({ auth: requireUser }, async ({ principal }) => {
  const { db } = await getAuthDeps();
  return json(await trainingSummary(db, new ObjectId(principal.userId)));
});
