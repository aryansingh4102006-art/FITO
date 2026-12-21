/**
 * AI body scan requests. Photos go to the FITO API only (never to an AI provider directly, and
 * no key lives in the app); the server checks consent, strips metadata, calls Gemini and keeps
 * only the text result. Nothing is stored unless the user saves it.
 */
import {
  bodyScanListSchema,
  bodyScanSchema,
  meResponseSchema,
  type BodyScan,
  type BodyScanList,
  type BodyScanRequest,
  type MeResponse,
} from '@fito/shared';
import { z } from 'zod';
import { session, type AuthorizedRequest } from '../auth/session';

const deletedSchema = z.object({ deleted: z.literal(true) });
const enc = encodeURIComponent;

/** Three photos up, then 10 to 30 s of analysis on the server. */
const SCAN_TIMEOUT_MS = 95_000;

export interface BodyScanApi {
  scan(body: BodyScanRequest): Promise<BodyScan>;
  list(cursor?: string | null): Promise<BodyScanList>;
  get(id: string): Promise<BodyScan>;
  save(id: string, photoIds: string[]): Promise<BodyScan>;
  remove(id: string): Promise<void>;
  setConsent(granted: boolean): Promise<MeResponse>;
}

export function createBodyScanApi(
  authorized: <T>(req: AuthorizedRequest<T>) => Promise<T>,
): BodyScanApi {
  return {
    scan: (body) =>
      authorized({
        method: 'POST',
        path: '/api/v1/scans/body',
        body,
        schema: bodyScanSchema,
        timeoutMs: SCAN_TIMEOUT_MS,
      }),
    list: (cursor) =>
      authorized({
        method: 'GET',
        path: `/api/v1/scans/body${cursor ? `?cursor=${enc(cursor)}` : ''}`,
        schema: bodyScanListSchema,
      }),
    get: (id) =>
      authorized({ method: 'GET', path: `/api/v1/scans/body/${enc(id)}`, schema: bodyScanSchema }),
    save: (id, photoIds) =>
      authorized({
        method: 'POST',
        path: `/api/v1/scans/body/${enc(id)}/save`,
        body: { photoIds },
        schema: bodyScanSchema,
      }),
    remove: async (id) => {
      await authorized({
        method: 'DELETE',
        path: `/api/v1/scans/body/${enc(id)}`,
        schema: deletedSchema,
      });
    },
    setConsent: (granted) =>
      authorized({
        method: 'PUT',
        path: '/api/v1/me/consents',
        body: { aiBodyPhotos: granted },
        schema: meResponseSchema,
      }),
  };
}

export const bodyScanApi: BodyScanApi = createBodyScanApi((req) => session.authorized(req));
