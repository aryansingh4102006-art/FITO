/**
 * Food scanner and diary requests. Every call is authenticated; the server derives the owner from
 * the access token. No AI keys or model calls live in the app: the photo goes to the FITO API,
 * which talks to Gemini.
 */
import {
  foodDaySchema,
  foodScanResponseSchema,
  meResponseSchema,
  type ConfirmFoodScanRequest,
  type FoodDay,
  type FoodScanRequest,
  type FoodScanResponse,
  type MeResponse,
} from '@fito/shared';
import { session, type AuthorizedRequest } from '../auth/session';

export interface NutritionApi {
  scanFood(image: FoodScanRequest['image']): Promise<FoodScanResponse>;
  confirmScan(scanId: string, body: ConfirmFoodScanRequest): Promise<FoodDay>;
  getDay(date: string): Promise<FoodDay>;
  deleteEntry(entryId: string): Promise<FoodDay>;
  setAiFoodConsent(granted: boolean): Promise<MeResponse>;
}

/** Image analysis takes 5 to 20 s on the server, plus the upload. */
const SCAN_TIMEOUT_MS = 60_000;

export function createNutritionApi(
  authorized: <T>(req: AuthorizedRequest<T>) => Promise<T>,
): NutritionApi {
  return {
    scanFood: (image) =>
      authorized({
        method: 'POST',
        path: '/api/v1/scans/food',
        body: { image },
        schema: foodScanResponseSchema,
        timeoutMs: SCAN_TIMEOUT_MS,
      }),
    confirmScan: (scanId, body) =>
      authorized({
        method: 'POST',
        path: `/api/v1/scans/food/${encodeURIComponent(scanId)}/confirm`,
        body,
        schema: foodDaySchema,
      }),
    getDay: (date) =>
      authorized({
        method: 'GET',
        path: `/api/v1/food-logs?date=${encodeURIComponent(date)}`,
        schema: foodDaySchema,
      }),
    deleteEntry: (entryId) =>
      authorized({
        method: 'DELETE',
        path: `/api/v1/food-logs/entries/${encodeURIComponent(entryId)}`,
        schema: foodDaySchema,
      }),
    setAiFoodConsent: (granted) =>
      authorized({
        method: 'PUT',
        path: '/api/v1/me/consents',
        body: { aiFoodPhotos: granted },
        schema: meResponseSchema,
      }),
  };
}

export const nutritionApi: NutritionApi = createNutritionApi((req) => session.authorized(req));
