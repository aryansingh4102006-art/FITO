import { FOOD_SCAN_IMAGE, foodScanRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getFoodScanDeps } from '@/server/modules/nutrition/deps';
import { scanFood } from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';
/** Image analysis takes 5 to 20 s; hosts with function timeouts must allow a minute. */
export const maxDuration = 60;

/** The base64 photo plus the JSON around it. */
const MAX_BODY_BYTES = FOOD_SCAN_IMAGE.maxBase64Length + 4 * 1024;

/**
 * POST /api/v1/scans/food: analyse a meal photo with AI and return an editable draft. The photo
 * is sent to Gemini for this request only and is never stored.
 */
export const POST = withHandler(
  { auth: requireUser, body: foodScanRequestSchema, maxBodyBytes: MAX_BODY_BYTES },
  async ({ principal, body, log }) => {
    const deps = await getFoodScanDeps();
    const scan = await scanFood(deps, new ObjectId(principal.userId), body.image);
    // Counts only: food names and nutrients are the user's diet information.
    log.info('food scanned', { itemCount: scan.items.length, foodDetected: scan.foodDetected });
    return json(scan, { status: 201 });
  },
);
