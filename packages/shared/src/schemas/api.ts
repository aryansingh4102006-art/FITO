import { z } from 'zod';

/** Error envelope returned by every FITO API error response (ARCHITECTURE.md §4.3). */
export const apiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'AI_UNAVAILABLE',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorBodySchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string(),
    details: z.array(z.unknown()).optional(),
  }),
  requestId: z.string(),
});
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

/**
 * Database reachability as seen by the API.
 * - `ok`: a ping succeeded.
 * - `unavailable`: a database is configured but did not answer.
 * - `not_configured`: no MONGODB_URI is set (allowed in development only).
 */
export const databaseStatusSchema = z.enum(['ok', 'unavailable', 'not_configured']);
export type DatabaseStatus = z.infer<typeof databaseStatusSchema>;

/** `status` is process liveness. `database` is reported separately and carries no internal details. */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('fito-api'),
  version: z.string(),
  time: z.iso.datetime(),
  database: databaseStatusSchema,
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
