import { getAiClient } from '@/server/ai/gemini';
import { DEFAULT_FOOD_SCAN_MODEL, getEnv } from '@/server/config/env';
import { getAuthDeps } from '@/server/modules/auth/deps';
import type { FoodScanDeps } from './service';

/** The database plus the AI client (null when GEMINI_API_KEY is not set). */
export async function getFoodScanDeps(): Promise<FoodScanDeps> {
  const { db } = await getAuthDeps();
  return {
    db,
    ai: getAiClient(),
    model: getEnv().ai?.foodScanModel ?? DEFAULT_FOOD_SCAN_MODEL,
  };
}
