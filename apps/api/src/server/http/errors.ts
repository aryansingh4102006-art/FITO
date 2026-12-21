import type { ApiErrorBody, ApiErrorCode } from '@fito/shared';

export const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  AI_UNAVAILABLE: 503,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

/** An expected, client-safe error. Anything else is reported as INTERNAL_ERROR without details. */
export class AppError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown[],
    /** Extra response headers, e.g. Retry-After on RATE_LIMITED. */
    readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }

  get status(): number {
    return STATUS_BY_CODE[this.code];
  }
}

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function errorBody(error: AppError, requestId: string): ApiErrorBody {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    },
    requestId,
  };
}

/** Converts any thrown value into the standard error response. Internal details are never leaked. */
export function errorResponse(error: unknown, requestId: string = newRequestId()): Response {
  const appError =
    error instanceof AppError ? error : new AppError('INTERNAL_ERROR', 'Something went wrong.');
  return Response.json(errorBody(appError, requestId), {
    status: appError.status,
    headers: { ...appError.headers, 'X-Request-Id': requestId, 'Cache-Control': 'no-store' },
  });
}
