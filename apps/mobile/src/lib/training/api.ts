/**
 * Workout tracker requests. Every call is authenticated; the server derives the owner from the
 * access token and validates everything again, so nothing here is trusted by the API.
 */
import {
  exerciseProgressSchema,
  lastPerformanceSchema,
  trainingSummarySchema,
  workoutHistorySchema,
  workoutPlanListSchema,
  workoutPlanSchema,
  workoutSessionSchema,
  type ExerciseProgress,
  type LastPerformance,
  type LogWorkoutRequest,
  type SavePlanRequest,
  type TrainingSummary,
  type WorkoutHistory,
  type WorkoutPlan,
  type WorkoutPlanList,
  type WorkoutSession,
} from '@fito/shared';
import { z } from 'zod';
import { session, type AuthorizedRequest } from '../auth/session';

const deletedSchema = z.object({ deleted: z.literal(true) });

export interface TrainingApi {
  summary(): Promise<TrainingSummary>;
  listPlans(): Promise<WorkoutPlanList>;
  getPlan(id: string): Promise<WorkoutPlan>;
  createPlan(body: SavePlanRequest): Promise<WorkoutPlan>;
  updatePlan(id: string, body: SavePlanRequest): Promise<WorkoutPlan>;
  activatePlan(id: string): Promise<WorkoutPlan>;
  deletePlan(id: string): Promise<void>;
  logWorkout(body: LogWorkoutRequest): Promise<WorkoutSession>;
  history(cursor?: string | null): Promise<WorkoutHistory>;
  getWorkout(id: string): Promise<WorkoutSession>;
  deleteWorkout(id: string): Promise<void>;
  exerciseProgress(exerciseId: string): Promise<ExerciseProgress>;
  lastPerformance(exerciseIds: string[]): Promise<LastPerformance>;
}

const enc = encodeURIComponent;

export function createTrainingApi(
  authorized: <T>(req: AuthorizedRequest<T>) => Promise<T>,
): TrainingApi {
  return {
    summary: () =>
      authorized({
        method: 'GET',
        path: '/api/v1/training/summary',
        schema: trainingSummarySchema,
      }),
    listPlans: () =>
      authorized({ method: 'GET', path: '/api/v1/workout-plans', schema: workoutPlanListSchema }),
    getPlan: (id) =>
      authorized({
        method: 'GET',
        path: `/api/v1/workout-plans/${enc(id)}`,
        schema: workoutPlanSchema,
      }),
    createPlan: (body) =>
      authorized({
        method: 'POST',
        path: '/api/v1/workout-plans',
        body,
        schema: workoutPlanSchema,
      }),
    updatePlan: (id, body) =>
      authorized({
        method: 'PUT',
        path: `/api/v1/workout-plans/${enc(id)}`,
        body,
        schema: workoutPlanSchema,
      }),
    activatePlan: (id) =>
      authorized({
        method: 'POST',
        path: `/api/v1/workout-plans/${enc(id)}/activate`,
        schema: workoutPlanSchema,
      }),
    deletePlan: async (id) => {
      await authorized({
        method: 'DELETE',
        path: `/api/v1/workout-plans/${enc(id)}`,
        schema: deletedSchema,
      });
    },
    logWorkout: (body) =>
      authorized({ method: 'POST', path: '/api/v1/workouts', body, schema: workoutSessionSchema }),
    history: (cursor) =>
      authorized({
        method: 'GET',
        path: `/api/v1/workouts${cursor ? `?cursor=${enc(cursor)}` : ''}`,
        schema: workoutHistorySchema,
      }),
    getWorkout: (id) =>
      authorized({
        method: 'GET',
        path: `/api/v1/workouts/${enc(id)}`,
        schema: workoutSessionSchema,
      }),
    deleteWorkout: async (id) => {
      await authorized({
        method: 'DELETE',
        path: `/api/v1/workouts/${enc(id)}`,
        schema: deletedSchema,
      });
    },
    exerciseProgress: (exerciseId) =>
      authorized({
        method: 'GET',
        path: `/api/v1/exercises/${enc(exerciseId)}/progress`,
        schema: exerciseProgressSchema,
      }),
    lastPerformance: (exerciseIds) =>
      authorized({
        method: 'GET',
        path: `/api/v1/exercises/last-performance?ids=${enc(exerciseIds.join(','))}`,
        schema: lastPerformanceSchema,
      }),
  };
}

export const trainingApi: TrainingApi = createTrainingApi((req) => session.authorized(req));
