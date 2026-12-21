/**
 * withHandler(): the one wrapper every API route handler goes through (ARCHITECTURE.md §4.1, §4.3).
 *
 * It gives each request an ID, enforces a JSON body size limit, parses body, query and route
 * params with Zod (unknown fields are stripped), runs the optional auth hook, converts every
 * thrown error into the standard envelope, and writes one structured access log line.
 *
 * Route handlers stay thin: they declare schemas and call a service.
 */
import { z } from 'zod';
import { getLogger, type Logger } from '@/server/log/logger';
import { AppError, errorResponse, newRequestId } from './errors';

/** Default request body limit (S7). Image bytes never pass through the API (ARCHITECTURE.md §6). */
export const DEFAULT_MAX_BODY_BYTES = 64 * 1024;

/** The authenticated caller. Ownership is always derived from this, never from the request. */
export interface Principal {
  userId: string;
  /** The session (refresh-token family) the access token belongs to. */
  sessionId: string;
}

/**
 * Resolves the caller from the request, or throws AppError('UNAUTHENTICATED').
 * Phase 1 provides the JWT verifier. Routes without an authenticator are public.
 */
export type Authenticator = ((req: Request) => Promise<Principal>) & {
  /**
   * Runs after every authenticated request that may write (not GET, HEAD or OPTIONS), whether the
   * handler succeeded or failed, before the response is returned. Errors are logged, never sent.
   */
  afterWrite?: (principal: Principal, log: Logger) => Promise<void>;
};

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

type RouteParams = Record<string, string | string[]>;

/** The second argument Next.js passes to route handlers. */
export interface NextRouteContext {
  params?: Promise<RouteParams>;
}

export interface HandlerContext<TBody, TQuery, TParams, TAuth extends boolean> {
  req: Request;
  requestId: string;
  log: Logger;
  body: TBody;
  query: TQuery;
  params: TParams;
  principal: TAuth extends true ? Principal : null;
}

export interface HandlerOptions<TBody, TQuery, TParams> {
  body?: z.ZodType<TBody>;
  query?: z.ZodType<TQuery>;
  params?: z.ZodType<TParams>;
  maxBodyBytes?: number;
}

type HandlerFn<TBody, TQuery, TParams, TAuth extends boolean> = (
  ctx: HandlerContext<TBody, TQuery, TParams, TAuth>,
) => Promise<Response> | Response;

/** JSON response with the given status. The request ID header is added by withHandler. */
export function json(
  data: unknown,
  init: { status?: number; headers?: HeadersInit } = {},
): Response {
  return Response.json(data, { status: init.status ?? 200, headers: init.headers });
}

/** Converts Zod issues into client-safe details: the field path and the rule that failed. */
function validationError(error: z.ZodError, where: 'body' | 'query' | 'params'): AppError {
  return new AppError(
    'VALIDATION_ERROR',
    `The request ${where} is invalid.`,
    error.issues.map((issue) => ({
      path: [where, ...issue.path.map(String)].join('.'),
      message: issue.message,
    })),
  );
}

async function readJsonBody(req: Request, maxBytes: number): Promise<unknown> {
  const contentType = req.headers.get('content-type') ?? '';
  if (!/^application\/json(\s*;|$)/i.test(contentType)) {
    throw new AppError('VALIDATION_ERROR', 'Send the request body as application/json.');
  }

  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge(maxBytes);

  // Content-Length can be absent or wrong, so the actual size is checked as well.
  const buffer = await req.arrayBuffer();
  if (buffer.byteLength > maxBytes) throw tooLarge(maxBytes);
  if (buffer.byteLength === 0) throw new AppError('VALIDATION_ERROR', 'The request body is empty.');

  try {
    return JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    throw new AppError('VALIDATION_ERROR', 'The request body is not valid JSON.');
  }
}

function tooLarge(maxBytes: number): AppError {
  return new AppError('PAYLOAD_TOO_LARGE', `The request body must be at most ${maxBytes} bytes.`);
}

/** Query string to a plain object. Repeated keys become arrays (`?muscle=a&muscle=b`). */
function queryObject(url: URL): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of url.searchParams) {
    const existing = out[key];
    out[key] =
      existing === undefined
        ? value
        : [...(Array.isArray(existing) ? existing : [existing]), value];
  }
  return out;
}

function parseWith<T>(
  schema: z.ZodType<T> | undefined,
  input: unknown,
  where: 'body' | 'query' | 'params',
): T {
  if (!schema) return undefined as T;
  const result = schema.safeParse(input);
  if (!result.success) throw validationError(result.error, where);
  return result.data;
}

function finalize(response: Response, requestId: string): Response {
  response.headers.set('X-Request-Id', requestId);
  if (!response.headers.has('Cache-Control')) response.headers.set('Cache-Control', 'no-store');
  return response;
}

/** A public route (no authentication). */
export function withHandler<TBody = undefined, TQuery = undefined, TParams = undefined>(
  options: HandlerOptions<TBody, TQuery, TParams> & { auth?: undefined },
  handler: HandlerFn<TBody, TQuery, TParams, false>,
): (req: Request, context?: NextRouteContext) => Promise<Response>;
/** An authenticated route: `ctx.principal` is always set. */
export function withHandler<TBody = undefined, TQuery = undefined, TParams = undefined>(
  options: HandlerOptions<TBody, TQuery, TParams> & { auth: Authenticator },
  handler: HandlerFn<TBody, TQuery, TParams, true>,
): (req: Request, context?: NextRouteContext) => Promise<Response>;
export function withHandler<TBody, TQuery, TParams>(
  options: HandlerOptions<TBody, TQuery, TParams> & { auth?: Authenticator },
  handler: HandlerFn<TBody, TQuery, TParams, boolean>,
): (req: Request, context?: NextRouteContext) => Promise<Response> {
  return async (req, context) => {
    const requestId = newRequestId();
    const startedAt = performance.now();
    const url = new URL(req.url);
    const log = getLogger().child({ requestId });
    let response: Response;
    let principal: Principal | null = null;

    try {
      // Authenticate first, so an anonymous caller learns nothing from validation errors.
      principal = options.auth ? await options.auth(req) : null;

      const params = parseWith(options.params, (await context?.params) ?? {}, 'params');
      const query = parseWith(options.query, queryObject(url), 'query');
      const body = options.body
        ? parseWith(
            options.body,
            await readJsonBody(req, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES),
            'body',
          )
        : (undefined as TBody);

      response = await handler({ req, requestId, log, body, query, params, principal });
    } catch (error) {
      if (!(error instanceof AppError)) {
        log.error('Unhandled error in route handler', {
          method: req.method,
          path: url.pathname,
          error,
        });
      }
      response = errorResponse(error, requestId);
    }

    const afterWrite = options.auth?.afterWrite;
    if (principal && afterWrite && !READ_ONLY_METHODS.has(req.method)) {
      try {
        await afterWrite(principal, log);
      } catch (error) {
        log.error('After-write hook failed', { method: req.method, path: url.pathname, error });
      }
    }

    // Path only, never the query string: queries can carry search text or dates.
    log.info('request', {
      method: req.method,
      path: url.pathname,
      status: response.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return finalize(response, requestId);
  };
}
