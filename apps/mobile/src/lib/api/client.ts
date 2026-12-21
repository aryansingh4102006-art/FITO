import {
  apiErrorBodySchema,
  healthResponseSchema,
  type ApiErrorCode,
  type HealthResponse,
} from '@fito/shared';
import type { z } from 'zod';
import { resolveApiBaseUrl } from '../config';

export type ClientErrorCode =
  ApiErrorCode | 'NETWORK_ERROR' | 'TIMEOUT' | 'INVALID_RESPONSE' | 'NOT_CONFIGURED';

export class ApiClientError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    message: string,
    readonly status?: number,
    readonly requestId?: string,
    /** Seconds to wait before retrying, from the server's Retry-After header (429). */
    readonly retryAfterSeconds?: number,
    /** Field-level validation details from the server, when it sent any. */
    readonly details?: unknown[],
  ) {
    super(message);
    this.name = 'ApiClientError';
  }

  /** True when the request never got an answer: offline, timed out or no server configured. */
  get isConnectivity(): boolean {
    return (
      this.code === 'NETWORK_ERROR' || this.code === 'TIMEOUT' || this.code === 'NOT_CONFIGURED'
    );
  }
}

export interface RequestOptions {
  baseUrl?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  accessToken?: string;
}

export interface ApiRequest<T> extends RequestOptions {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  /** Response contract. `null` means the endpoint answers 204 No Content. */
  schema: z.ZodType<T> | null;
}

/**
 * Sends a JSON request and validates the response against a shared contract. Never trusts an
 * unvalidated payload, and turns every failure into an ApiClientError with a readable message.
 */
export async function apiRequest<T>(request: ApiRequest<T>): Promise<T> {
  const baseUrl = request.baseUrl === undefined ? resolveApiBaseUrl() : request.baseUrl;
  if (!baseUrl)
    throw new ApiClientError('NOT_CONFIGURED', 'The FITO API address is not configured.');

  const fetchImpl = request.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? 10_000);

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (request.body !== undefined) headers['Content-Type'] = 'application/json';
  if (request.accessToken) headers.Authorization = `Bearer ${request.accessToken}`;

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${request.path}`, {
      method: request.method,
      headers,
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
      signal: controller.signal,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    throw new ApiClientError(
      aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
      aborted ? 'The server took too long to respond.' : 'Could not reach the FITO server.',
    );
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204 && request.schema === null) return undefined as T;

  const json: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsed = apiErrorBodySchema.safeParse(json);
    if (parsed.success) {
      const retryAfter = Number(response.headers.get('retry-after'));
      throw new ApiClientError(
        parsed.data.error.code,
        parsed.data.error.message,
        response.status,
        parsed.data.requestId,
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
        parsed.data.error.details,
      );
    }
    throw new ApiClientError(
      'INVALID_RESPONSE',
      `Unexpected server response (${response.status}).`,
      response.status,
    );
  }

  if (request.schema === null) return undefined as T;
  const parsed = request.schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiClientError(
      'INVALID_RESPONSE',
      'The server response did not match the expected format.',
      response.status,
    );
  }
  return parsed.data;
}

/** GET a JSON resource and validate it against a shared contract. */
export function apiGet<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  return apiRequest({ ...options, method: 'GET', path, schema });
}

export function getHealth(options?: RequestOptions): Promise<HealthResponse> {
  return apiGet('/api/v1/health', healthResponseSchema, options);
}
