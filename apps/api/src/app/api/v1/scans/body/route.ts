import {
  BODY_SCAN_IMAGE,
  BODY_SCAN_LIMITS,
  bodyScanListQuerySchema,
  bodyScanRequestSchema,
} from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { getBodyScanDeps } from '@/server/modules/body-scan/deps';
import { listBodyScans, scanBody } from '@/server/modules/body-scan/service';

export const dynamic = 'force-dynamic';
/** Analysing up to three photos takes 10 to 30 s; hosts with function timeouts must allow more. */
export const maxDuration = 90;

/** Up to three base64 photos plus the JSON around them. */
const MAX_BODY_BYTES = BODY_SCAN_LIMITS.photosMax * BODY_SCAN_IMAGE.maxBase64Length + 8 * 1024;

/** Body scan results are health information: never cached by anything between. */
const PRIVATE = { 'cache-control': 'private, no-store' };

/**
 * POST /api/v1/scans/body: analyse one to three body photos with AI and return a draft result.
 * The photos are sent to Gemini for this request only and are never stored or logged here.
 */
export const POST = withHandler(
  { auth: requireUser, body: bodyScanRequestSchema, maxBodyBytes: MAX_BODY_BYTES },
  async ({ principal, body, log }) => {
    const deps = await getBodyScanDeps();
    const { scan, replayed } = await scanBody(deps, new ObjectId(principal.userId), body);
    // Counts only: the observations are the user's health information.
    log.info('body scanned', {
      photoCount: body.photos.length,
      analysable: scan.analysable,
      replayed,
    });
    return json(scan, { status: replayed ? 200 : 201, headers: PRIVATE });
  },
);

/** GET /api/v1/scans/body?cursor=: your saved body scans, newest first. */
export const GET = withHandler(
  { auth: requireUser, query: bodyScanListQuerySchema },
  async ({ principal, query }) => {
    const { db } = await getAuthDeps();
    return json(await listBodyScans(db, new ObjectId(principal.userId), query.cursor), {
      headers: PRIVATE,
    });
  },
);
