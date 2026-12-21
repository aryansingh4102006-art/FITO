/**
 * AI food scanner and food diary (ARCHITECTURE.md §4.4, §5).
 *
 * Flow: scanFood() validates the photo, checks consent and limits, asks Gemini for a structured
 * estimate, sanitises it and stores a draft (never the photo). confirmFoodScan() turns the user's
 * reviewed items into diary entries, computing every number on the server from the draft's
 * per-100 g values and the confirmed grams. The diary is read and edited per local day.
 */
import {
  addLocalDays,
  confidenceLevelFor,
  foodRefKey,
  localDateIn,
  MEALS,
  PORTION_REASON_MESSAGES,
  resolvePortion,
  scaleNutrients,
  sumNutrients,
  type AddFoodEntriesRequest,
  type ConfirmFoodScanRequest,
  type FoodDay,
  type FoodLogEntry,
  type FoodScanRequest,
  type FoodScanResponse,
  type FoodServing,
  type Nutrients,
  type Portion,
  type UpdateFoodEntryRequest,
} from '@fito/shared';
import { ObjectId, type Db } from 'mongodb';
import { AiCallError, type AiClient } from '@/server/ai/gemini';
import {
  FOOD_SCAN_PROMPT,
  FOOD_SCAN_PROMPT_VERSION,
  FOOD_SCAN_RESPONSE_SCHEMA,
  FOOD_SCAN_SYSTEM_INSTRUCTION,
  modelFoodScanSchema,
  type ModelFoodScan,
} from '@/server/ai/prompts/food-scan';
import type { AiRequestDoc, FoodLogEntryDoc, FoodScanDoc, UserDoc } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { getLogger } from '@/server/log/logger';
import { resolveFoods } from '@/server/modules/foods/service';
import { findUserById } from '@/server/modules/users/repository';
import { itemsFromModel, notesFromModel } from './estimates';
import { validateScanImage } from './image';
import * as repo from './repository';

const MINUTE = 60;
export const NUTRITION_LIMITS = {
  scanBurst: { name: 'food-scan:user', limit: 10, windowSeconds: 10 * MINUTE },
  scanDaily: { name: 'food-scan-day:user', limit: 60, windowSeconds: 24 * 60 * MINUTE },
  diaryWrite: { name: 'food-log-write:user', limit: 120, windowSeconds: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

/** Drafts the user never confirms are deleted after a day. */
export const SCAN_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
/** How far back a meal can be logged, and forward (time zones differ from the server's). */
export const DIARY_DAYS_BACK = 30;

export const AI_FOOD_CONSENT_REQUIRED =
  'Allow FITO to analyse your food photos with AI before scanning a meal.';
export const SCAN_NOT_CONFIGURED = 'Food scanning is not set up on this server yet.';
const SESSION_EXPIRED = 'Your session has ended. Sign in again.';

const AI_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_TOKENS = 4096;

export interface FoodScanDeps {
  db: Db;
  /** Null when GEMINI_API_KEY is not configured. */
  ai: AiClient | null;
  model: string;
}

async function activeUser(db: Db, userId: ObjectId): Promise<UserDoc> {
  const user = await findUserById(db, userId);
  if (!user || user.status !== 'active') throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  return user;
}

const timeZoneOf = (user: UserDoc) => user.profile?.timeZone ?? 'UTC';

function toScanView(doc: FoodScanDoc): FoodScanResponse {
  const items = doc.items.map((item, index) => ({
    id: String(index),
    name: item.name,
    portion: item.portion,
    grams: item.grams,
    per100g: item.per100g,
    nutrients: scaleNutrients(item.per100g, item.grams),
    confidence: item.confidence,
    confidenceLevel: confidenceLevelFor(item.confidence),
    uncertainty: item.uncertainty ?? null,
  }));
  const lowest = items.length > 0 ? Math.min(...items.map((i) => i.confidence)) : null;
  return {
    id: doc._id.toHexString(),
    foodDetected: doc.foodDetected && items.length > 0,
    items,
    totals: sumNutrients(items.map((i) => i.nutrients)),
    overallConfidence: lowest === null ? null : confidenceLevelFor(lowest),
    notes: doc.notes ?? null,
    expiresAt: (
      doc.expiresAt ?? new Date(doc.createdAt.getTime() + SCAN_DRAFT_TTL_MS)
    ).toISOString(),
  };
}

/** A user-facing error for a failed AI call. */
function scanError(error: AiCallError): AppError {
  switch (error.failure) {
    case 'rejected':
      return new AppError(
        'VALIDATION_ERROR',
        "This photo couldn't be analysed. Try a clearer photo of the food.",
      );
    case 'timeout':
      return new AppError('AI_UNAVAILABLE', 'The food scanner took too long. Try again.');
    case 'rate_limited':
      return new AppError(
        'AI_UNAVAILABLE',
        'The food scanner is busy right now. Try again in a minute.',
      );
    case 'unauthorized':
      return new AppError('AI_UNAVAILABLE', 'Food scanning is temporarily unavailable.');
    default:
      return new AppError(
        'AI_UNAVAILABLE',
        "FITO couldn't analyse this photo right now. Try again.",
      );
  }
}

/** Failures worth one more attempt: a malformed or cut-off answer, or a transient outage. */
const RETRYABLE = new Set(['upstream', 'incomplete', 'invalid_json', 'schema']);

/** POST /scans/food. */
export async function scanFood(
  deps: FoodScanDeps,
  userId: ObjectId,
  image: FoodScanRequest['image'],
  now = new Date(),
): Promise<FoodScanResponse> {
  const { db, ai } = deps;
  if (!ai) throw new AppError('AI_UNAVAILABLE', SCAN_NOT_CONFIGURED);

  const user = await activeUser(db, userId);
  if (!user.consents.aiFoodPhotos?.granted) {
    throw new AppError('FORBIDDEN', AI_FOOD_CONSENT_REQUIRED, [
      { reason: 'AI_FOOD_PHOTOS_CONSENT_REQUIRED' },
    ]);
  }
  validateScanImage(image);
  const subject = userId.toHexString();
  await enforceRateLimit(db, NUTRITION_LIMITS.scanBurst, subject, now);
  await enforceRateLimit(db, NUTRITION_LIMITS.scanDaily, subject, now);

  const started = performance.now();
  let answer: ModelFoodScan | null = null;
  let usage: { inputTokens?: number; outputTokens?: number } = {};
  let failure: string | null = null;
  let lastError: AiCallError | null = null;
  let attempts = 0;

  while (attempts < 2 && !answer) {
    attempts += 1;
    try {
      const result = await ai.generateStructured({
        model: deps.model,
        systemInstruction: FOOD_SCAN_SYSTEM_INSTRUCTION,
        prompt: FOOD_SCAN_PROMPT,
        image: { mimeType: image.mimeType, data: image.data },
        schema: FOOD_SCAN_RESPONSE_SCHEMA,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        thinkingLevel: 'low',
        timeoutMs: AI_TIMEOUT_MS,
      });
      usage = result.usage;
      const parsed = modelFoodScanSchema.safeParse(result.value);
      if (parsed.success) {
        answer = parsed.data;
        failure = null;
      } else {
        failure = 'schema';
        lastError = new AiCallError('invalid_json', 'Gemini answer does not match the schema');
      }
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      failure = error.failure;
      lastError = error;
      if (error.failure === 'unauthorized') {
        getLogger().error('Gemini refused the API key or project', {
          httpStatus: error.httpStatus,
        });
      }
    }
    if (failure && !RETRYABLE.has(failure)) break;
  }

  const audit: Omit<AiRequestDoc, '_id'> = {
    userId,
    feature: 'food_scan',
    model: deps.model,
    promptVersion: FOOD_SCAN_PROMPT_VERSION,
    status: answer ? 'success' : failure === 'schema' ? 'validation_failed' : 'error',
    attempts,
    latencyMs: Math.round(performance.now() - started),
    ...(usage.inputTokens !== undefined ? { inputTokens: usage.inputTokens } : {}),
    ...(usage.outputTokens !== undefined ? { outputTokens: usage.outputTokens } : {}),
    ...(failure ? { errorCode: failure } : {}),
    createdAt: now,
  };
  const aiRequestId = await repo.insertAiRequest(db, audit);

  if (!answer) throw scanError(lastError ?? new AiCallError('upstream', 'No answer'));

  const items = itemsFromModel(answer);
  const notes = notesFromModel(answer);
  const scan = await repo.insertFoodScan(db, {
    userId,
    status: 'ready',
    foodDetected: answer.foodDetected && items.length > 0,
    items,
    ...(notes ? { notes } : {}),
    model: deps.model,
    promptVersion: FOOD_SCAN_PROMPT_VERSION,
    aiRequestId,
    expiresAt: new Date(now.getTime() + SCAN_DRAFT_TTL_MS),
    createdAt: now,
    updatedAt: now,
  });
  return toScanView(scan);
}

function toEntryView(doc: FoodLogEntryDoc): FoodLogEntry {
  return {
    id: doc._id.toHexString(),
    localDate: doc.localDate,
    meal: doc.meal,
    name: doc.name,
    grams: doc.grams,
    nutrients: doc.nutrients,
    source: doc.source,
    confidenceLevel: doc.confidence === undefined ? null : confidenceLevelFor(doc.confidence),
    loggedAt: doc.loggedAt.toISOString(),
    food: doc.foodRef ? { source: doc.foodRef.source, id: doc.foodRef.id } : null,
    portion: doc.portion ?? null,
  };
}

function toDayView(date: string, docs: FoodLogEntryDoc[]): FoodDay {
  const meals = Object.fromEntries(
    MEALS.map((meal) => [meal, [] as FoodLogEntry[]]),
  ) as FoodDay['meals'];
  for (const doc of docs) meals[doc.meal].push(toEntryView(doc));
  return { date, totals: sumNutrients(docs.map((d) => d.nutrients)), meals };
}

/** Rejects dates the user cannot mean: in the future, or longer ago than the diary allows. */
function assertDiaryDate(user: UserDoc, localDate: string, now: Date): void {
  const today = localDateIn(timeZoneOf(user), now);
  if (localDate > addLocalDays(today, 1) || localDate < addLocalDays(today, -DIARY_DAYS_BACK)) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Meals can be logged for today or up to ${DIARY_DAYS_BACK} days back.`,
    );
  }
}

/** POST /scans/food/:id/confirm. */
export async function confirmFoodScan(
  db: Db,
  userId: ObjectId,
  scanId: ObjectId,
  body: ConfirmFoodScanRequest,
  now = new Date(),
): Promise<FoodDay> {
  const user = await activeUser(db, userId);
  await enforceRateLimit(db, NUTRITION_LIMITS.diaryWrite, userId.toHexString(), now);
  assertDiaryDate(user, body.localDate, now);

  const scan = await repo.findFoodScan(db, userId, scanId);
  if (!scan || (scan.status === 'ready' && (!scan.expiresAt || scan.expiresAt <= now))) {
    throw new AppError('NOT_FOUND', 'This scan has expired. Scan your meal again.');
  }
  if (scan.status === 'confirmed') {
    throw new AppError('CONFLICT', 'This meal is already saved to your diary.');
  }

  const chosen = body.items.map((choice) => {
    const index = Number(choice.itemId);
    const item = Number.isInteger(index) ? scan.items[index] : undefined;
    if (!item) {
      throw new AppError('VALIDATION_ERROR', 'The scan does not contain one of these items.');
    }
    return { item, name: choice.name, grams: choice.grams };
  });

  const expiresAt = scan.expiresAt!;
  if (!(await repo.claimFoodScan(db, userId, scanId, now))) {
    throw new AppError('CONFLICT', 'This meal is already saved to your diary.');
  }

  let entryIds: ObjectId[];
  try {
    entryIds = await repo.insertFoodEntries(
      db,
      chosen.map(({ item, name, grams }, i) => ({
        userId,
        localDate: body.localDate,
        // Keeps the reviewed order within the meal.
        loggedAt: new Date(now.getTime() + i),
        meal: body.meal,
        name,
        grams,
        nutrients: scaleNutrients(item.per100g, grams),
        per100g: item.per100g,
        source: 'ai_scan',
        foodScanId: scanId,
        confidence: item.confidence,
        createdAt: now,
        updatedAt: now,
      })),
    );
  } catch (error) {
    await repo.releaseFoodScan(db, userId, scanId, expiresAt);
    throw error;
  }
  await repo.recordConfirmedEntries(db, userId, scanId, entryIds);
  return toDayView(body.localDate, await repo.findDayEntries(db, userId, body.localDate));
}

/** GET /food-logs?date=. */
export async function getFoodDay(db: Db, userId: ObjectId, localDate: string): Promise<FoodDay> {
  await activeUser(db, userId);
  return toDayView(localDate, await repo.findDayEntries(db, userId, localDate));
}

/** DELETE /food-logs/entries/:id. Returns the entry's day after the deletion. */
export async function deleteFoodEntry(
  db: Db,
  userId: ObjectId,
  entryId: ObjectId,
  now = new Date(),
): Promise<FoodDay> {
  await activeUser(db, userId);
  await enforceRateLimit(db, NUTRITION_LIMITS.diaryWrite, userId.toHexString(), now);
  const deleted = await repo.deleteFoodEntry(db, userId, entryId);
  if (!deleted) throw new AppError('NOT_FOUND', 'This entry is no longer in your diary.');
  return toDayView(deleted.localDate, await repo.findDayEntries(db, userId, deleted.localDate));
}

/** Grams for a portion of a food, or a validation error explaining why it does not fit. */
function gramsFor(servings: readonly FoodServing[], portion: Portion) {
  const resolved = resolvePortion(servings, portion);
  if (!resolved.ok)
    throw new AppError('VALIDATION_ERROR', PORTION_REASON_MESSAGES[resolved.reason]);
  return resolved;
}

/**
 * POST /food-logs/entries: log foods from the catalogue or the user's custom foods. The server
 * looks up each food and computes grams and nutrients itself; the request carries none.
 */
export async function addFoodEntries(
  db: Db,
  userId: ObjectId,
  body: AddFoodEntriesRequest,
  now = new Date(),
): Promise<FoodDay> {
  const user = await activeUser(db, userId);
  await enforceRateLimit(db, NUTRITION_LIMITS.diaryWrite, userId.toHexString(), now);
  assertDiaryDate(user, body.localDate, now);

  const foods = await resolveFoods(
    db,
    userId,
    body.items.map((i) => i.food),
  );
  const docs = body.items.map((item, i): Omit<FoodLogEntryDoc, '_id'> => {
    const food = foods.get(foodRefKey(item.food))!;
    const { grams, label } = gramsFor(food.servings, item.portion);
    return {
      userId,
      localDate: body.localDate,
      // Keeps the order the foods were added in.
      loggedAt: new Date(now.getTime() + i),
      meal: body.meal,
      name: food.name,
      grams,
      nutrients: scaleNutrients(food.per100g, grams),
      per100g: food.per100g,
      source: 'manual',
      foodRef: food.ref,
      portion: { unit: item.portion.unit, amount: item.portion.amount, label },
      createdAt: now,
      updatedAt: now,
    };
  });
  await repo.insertFoodEntries(db, docs);
  return toDayView(body.localDate, await repo.findDayEntries(db, userId, body.localDate));
}

/** Per-100 g values of an entry: stored since the first release, derived for safety otherwise. */
function per100gOf(doc: FoodLogEntryDoc): Nutrients {
  if (doc.per100g) return doc.per100g;
  const f = doc.grams > 0 ? 100 / doc.grams : 0;
  return {
    kcal: doc.nutrients.kcal * f,
    proteinG: doc.nutrients.proteinG * f,
    carbsG: doc.nutrients.carbsG * f,
    fatG: doc.nutrients.fatG * f,
    fiberG: doc.nutrients.fiberG * f,
  };
}

/**
 * PATCH /food-logs/entries/:id: change the quantity or the meal. The entry is rescaled from the
 * per-100 g values it was logged with, so editing a custom food later never rewrites history.
 */
export async function updateFoodEntry(
  db: Db,
  userId: ObjectId,
  entryId: ObjectId,
  body: UpdateFoodEntryRequest,
  now = new Date(),
): Promise<FoodDay> {
  const user = await activeUser(db, userId);
  await enforceRateLimit(db, NUTRITION_LIMITS.diaryWrite, userId.toHexString(), now);
  const entry = await repo.findFoodEntry(db, userId, entryId);
  if (!entry) throw new AppError('NOT_FOUND', 'This entry is no longer in your diary.');
  assertDiaryDate(user, entry.localDate, now);

  const set: Parameters<typeof repo.updateFoodEntry>[3] = { updatedAt: now };
  if (body.meal) set.meal = body.meal;
  if (body.portion) {
    let servings: FoodServing[] = [];
    if (body.portion.unit !== 'g') {
      if (!entry.foodRef) {
        throw new AppError('VALIDATION_ERROR', 'Change this entry in grams.');
      }
      try {
        servings = (await resolveFoods(db, userId, [entry.foodRef])).get(
          foodRefKey(entry.foodRef),
        )!.servings;
      } catch (error) {
        if (error instanceof AppError && error.code === 'NOT_FOUND') {
          throw new AppError('VALIDATION_ERROR', 'This food was deleted. Change it in grams.');
        }
        throw error;
      }
    }
    const { grams, label } = gramsFor(servings, body.portion);
    set.grams = grams;
    set.nutrients = scaleNutrients(per100gOf(entry), grams);
    // Scanner entries keep no portion: their grams are the whole story.
    if (entry.foodRef)
      set.portion = { unit: body.portion.unit, amount: body.portion.amount, label };
  }
  const updated = await repo.updateFoodEntry(db, userId, entryId, set);
  if (!updated) throw new AppError('NOT_FOUND', 'This entry is no longer in your diary.');
  return toDayView(updated.localDate, await repo.findDayEntries(db, userId, updated.localDate));
}

/** Route params: a 24-character hex id. */
export function parseObjectId(id: string, what: string): ObjectId {
  if (!ObjectId.isValid(id) || id.length !== 24)
    throw new AppError('NOT_FOUND', `${what} not found.`);
  return new ObjectId(id);
}
