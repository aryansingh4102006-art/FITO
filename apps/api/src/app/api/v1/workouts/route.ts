import { logWorkoutRequestSchema, workoutHistoryQuerySchema } from '@fito/shared';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/server/auth/authenticate';
import { json, withHandler } from '@/server/http/handler';
import { getAuthDeps } from '@/server/modules/auth/deps';
import { listWorkouts, logWorkout } from '@/server/modules/training/service';

export const dynamic = 'force-dynamic';

/** GET /api/v1/workouts?cursor=: workout history, newest first, 20 per page. */
export const GET = withHandler(
  { auth: requireUser, query: workoutHistoryQuerySchema },
  async ({ principal, query }) => {
    const { db } = await getAuthDeps();
    return json(await listWorkouts(db, new ObjectId(principal.userId), query.cursor));
  },
);

/**
 * POST /api/v1/workouts: upload a finished workout. 201 when stored, 200 with the stored session
 * when this clientId was already uploaded (a retry after a lost response).
 */
export const POST = withHandler(
  { auth: requireUser, body: logWorkoutRequestSchema },
  async ({ principal, body, log }) => {
    const { db } = await getAuthDeps();
    const { session, created } = await logWorkout(db, new ObjectId(principal.userId), body);
    log.info('workout logged', {
      created,
      exercises: session.exercises.length,
      sets: session.totalSets,
      prs: session.prs.length,
    });
    return json(session, { status: created ? 201 : 200 });
  },
);
