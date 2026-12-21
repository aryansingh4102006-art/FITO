import { AppError, errorResponse } from '@/server/http/errors';

/** Unknown API routes return the standard JSON error envelope instead of an HTML 404 page. */
function notFound(): Response {
  return errorResponse(new AppError('NOT_FOUND', 'No such API route.'));
}

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
