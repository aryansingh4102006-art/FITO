import { getAiClient } from '@/server/ai/gemini';
import { DEFAULT_FOOD_SCAN_MODEL, getEnv } from '@/server/config/env';
import { getAuthDeps } from '@/server/modules/auth/deps';
import type { BodyScanDeps } from './service';

/** The database plus the AI client (null when GEMINI_API_KEY is not set). */
export async function getBodyScanDeps(): Promise<BodyScanDeps> {
  const { db } = await getAuthDeps();
  return {
    db,
    ai: getAiClient(),
    model: getEnv().ai?.bodyScanModel ?? DEFAULT_FOOD_SCAN_MODEL,
  };
}
