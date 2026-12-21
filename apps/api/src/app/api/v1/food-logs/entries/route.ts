import { addFoodEntriesRequestSchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { addFoodEntries } from '@/server/modules/nutrition/service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/v1/food-logs/entries: add catalogue or custom foods to a meal. The server computes
 * grams and nutrients; returns the updated day.
 */
export const POST = withHandler(
  { auth: requireUser, body: addFoodEntriesRequestSchema },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    const day = await addFoodEntries(db, new ObjectId(principal.userId), body);
    // Counts only: what someone eats is their health information.
    log.info('foods logged', { itemCount: body.items.length, meal: body.meal });
    return json(day, { status: 201 });
  },
);
