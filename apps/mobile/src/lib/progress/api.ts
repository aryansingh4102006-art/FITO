/**
 * Progress requests: body measurements, goals, analytics and private photos. Every call is
 * authenticated and the server re-validates everything; analytics are computed on the server
 * from the user's own workouts, diary and measurements.
 */
import {
  achievementsResponseSchema,
  bodyMeasurementSchema,
  bodyProgressSchema,
  goalsResponseSchema,
  measurementHistorySchema,
  meResponseSchema,
  nutritionTrendSchema,
  progressPhotoImageSchema,
  progressPhotoListSchema,
  progressPhotoSchema,
  strengthProgressSchema,
  trainingProgressSchema,
  type AchievementsResponse,
  type BodyMeasurement,
  type BodyProgress,
  type GoalsResponse,
  type LogMeasurementRequest,
  type MeasurementHistory,
  type MeResponse,
  type NutritionTrend,
  type PhotoPose,
  type PhotoVariant,
  type ProgressPhoto,
  type ProgressPhotoImage,
  type ProgressPhotoList,
  type ReplaceMeasurementRequest,
  type StrengthProgress,
  type TrainingProgress,
  type UploadProgressPhotoRequest,
} from '@fito/shared';
import { z } from 'zod';
import { session, type AuthorizedRequest } from '../auth/session';

const deletedSchema = z.object({ deleted: z.literal(true) });
const enc = encodeURIComponent;

export type TrendDays = 7 | 30 | 90;

export interface ProgressApi {
  body(): Promise<BodyProgress>;
  goals(): Promise<GoalsResponse>;
  setWeightGoal(weightKg: number | null): Promise<GoalsResponse>;
  training(): Promise<TrainingProgress>;
  strength(): Promise<StrengthProgress>;
  nutrition(days: TrendDays): Promise<NutritionTrend>;
  achievements(): Promise<AchievementsResponse>;
  measurements(cursor?: string | null): Promise<MeasurementHistory>;
  logMeasurement(body: LogMeasurementRequest): Promise<BodyMeasurement>;
  replaceMeasurement(id: string, body: ReplaceMeasurementRequest): Promise<BodyMeasurement>;
  deleteMeasurement(id: string): Promise<void>;
  photos(options?: { cursor?: string | null; pose?: PhotoPose | null }): Promise<ProgressPhotoList>;
  uploadPhoto(body: UploadProgressPhotoRequest): Promise<ProgressPhoto>;
  photoImage(id: string, variant: PhotoVariant): Promise<ProgressPhotoImage>;
  deletePhoto(id: string): Promise<void>;
  setPhotoConsent(granted: boolean): Promise<MeResponse>;
}

/** Uploading two images on a phone connection can take a while. */
const UPLOAD_TIMEOUT_MS = 60_000;
const IMAGE_TIMEOUT_MS = 30_000;

export function createProgressApi(
  authorized: <T>(req: AuthorizedRequest<T>) => Promise<T>,
): ProgressApi {
  const get = <T>(path: string, schema: z.ZodType<T>, timeoutMs?: number) =>
    authorized({ method: 'GET', path, schema, timeoutMs });
  return {
    body: () => get('/api/v1/progress/body', bodyProgressSchema),
    goals: () => get('/api/v1/progress/goals', goalsResponseSchema),
    setWeightGoal: (weightKg) =>
      authorized({
        method: 'PUT',
        path: '/api/v1/progress/goals',
        body: { weightKg },
        schema: goalsResponseSchema,
      }),
    training: () => get('/api/v1/progress/training', trainingProgressSchema),
    strength: () => get('/api/v1/progress/strength', strengthProgressSchema),
    nutrition: (days) => get(`/api/v1/progress/nutrition?days=${days}`, nutritionTrendSchema),
    achievements: () => get('/api/v1/progress/achievements', achievementsResponseSchema),
    measurements: (cursor) =>
      get(
        `/api/v1/body/measurements${cursor ? `?cursor=${enc(cursor)}` : ''}`,
        measurementHistorySchema,
      ),
    logMeasurement: (body) =>
      authorized({
        method: 'POST',
        path: '/api/v1/body/measurements',
        body,
        schema: bodyMeasurementSchema,
      }),
    replaceMeasurement: (id, body) =>
      authorized({
        method: 'PUT',
        path: `/api/v1/body/measurements/${enc(id)}`,
        body,
        schema: bodyMeasurementSchema,
      }),
    deleteMeasurement: async (id) => {
      await authorized({
        method: 'DELETE',
        path: `/api/v1/body/measurements/${enc(id)}`,
        schema: deletedSchema,
      });
    },
    photos: ({ cursor, pose } = {}) => {
      const query = new URLSearchParams();
      if (cursor) query.set('cursor', cursor);
      if (pose) query.set('pose', pose);
      const qs = query.toString();
      return get(`/api/v1/progress-photos${qs ? `?${qs}` : ''}`, progressPhotoListSchema);
    },
    uploadPhoto: (body) =>
      authorized({
        method: 'POST',
        path: '/api/v1/progress-photos',
        body,
        schema: progressPhotoSchema,
        timeoutMs: UPLOAD_TIMEOUT_MS,
      }),
    photoImage: (id, variant) =>
      get(
        `/api/v1/progress-photos/${enc(id)}/image?variant=${variant}`,
        progressPhotoImageSchema,
        IMAGE_TIMEOUT_MS,
      ),
    deletePhoto: async (id) => {
      await authorized({
        method: 'DELETE',
        path: `/api/v1/progress-photos/${enc(id)}`,
        schema: deletedSchema,
      });
    },
    setPhotoConsent: (granted) =>
      authorized({
        method: 'PUT',
        path: '/api/v1/me/consents',
        body: { storeBodyPhotos: granted },
        schema: meResponseSchema,
      }),
  };
}

export const progressApi: ProgressApi = createProgressApi((req) => session.authorized(req));
