/**
 * AI body scanner (ARCHITECTURE.md §4, §5, §8; DATABASE_SCHEMA.md `body_scans`).
 *
 * scanBody() checks consent, the photos and the limits, reserves the request id (so a retried or
 * doubled request never runs a second analysis), asks Gemini for structured observations,
 * sanitises them and stores a draft. The photos are never stored here: they go to Gemini for this
 * one request. saveBodyScan() keeps a draft in the user's history, optionally linked to progress
 * photos the app uploaded through the existing encrypted photo endpoint.
 */
import {
  BODY_SCAN_DISCLAIMER,
  BODY_SCAN_IMAGE,
  BODY_SCAN_LIMITS,
  confidenceLevelFor,
  localDateIn,
  type BodyScan,
  type BodyScanList,
  type BodyScanRequest,
  type SaveBodyScanRequest,
} from '@fito/shared';
import { MongoServerError, ObjectId, type Db, type Filter } from 'mongodb';
import { AiCallError, type AiClient } from '@/server/ai/gemini';
import {
  BODY_SCAN_PROMPT,
  BODY_SCAN_PROMPT_VERSION,
  BODY_SCAN_RESPONSE_SCHEMA,
  BODY_SCAN_SYSTEM_INSTRUCTION,
  modelBodyScanSchema,
  type ModelBodyScan,
} from '@/server/ai/prompts/body-scan';
import {
  getCollections,
  type AiRequestDoc,
  type BodyScanDoc,
  type UserDoc,
} from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { getLogger } from '@/server/log/logger';
import { findUserById } from '@/server/modules/users/repository';
import { inspectJpeg } from '@/server/storage/jpeg';
import { sanitiseBodyScan } from './sanitise';

const MINUTE = 60;
export const BODY_SCAN_LIMITS_RULES = {
  scanBurst: { name: 'body-scan:user', limit: 3, windowSeconds: 10 * MINUTE },
  scanDaily: { name: 'body-scan-day:user', limit: 10, windowSeconds: 24 * 60 * MINUTE },
  write: { name: 'body-scan-write:user', limit: 60, windowSeconds: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

/** Unsaved results are deleted after a day. */
export const BODY_SCAN_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
/** A placeholder whose request died mid-analysis frees its request id after this. */
const PROCESSING_TTL_MS = 5 * 60 * 1000;

export const AI_BODY_CONSENT_REQUIRED =
  'Allow FITO to analyse your body photos with AI before starting a body scan.';
export const BODY_SCAN_NOT_CONFIGURED = 'Body scanning is not set up on this server yet.';
export const BODY_SCAN_NOT_FOUND = 'That body scan is no longer in your history.';
export const BODY_SCAN_IN_PROGRESS = 'This scan is still being analysed. Wait a moment.';
export const BODY_SCAN_NOT_SAVEABLE =
  "These photos couldn't be analysed, so there is nothing to save. Retake them and try again.";
const SESSION_EXPIRED = 'Your session has ended. Sign in again.';

const AI_TIMEOUT_MS = 50_000;
const MAX_OUTPUT_TOKENS = 4096;
const RETRYABLE = new Set(['upstream', 'incomplete', 'invalid_json', 'schema']);

export interface BodyScanDeps {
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

const level = (confidence: number) => confidenceLevelFor(confidence);

function toView(doc: BodyScanDoc, keptPhotos: Set<string>): BodyScan {
  const r = doc.result;
  if (!r) throw new AppError('NOT_FOUND', BODY_SCAN_NOT_FOUND);
  return {
    id: doc._id.toHexString(),
    status: doc.status === 'saved' ? 'saved' : 'draft',
    createdAt: doc.createdAt.toISOString(),
    localDate: doc.localDate,
    poses: doc.poses,
    analysable: r.analysable,
    qualityIssues: r.qualityIssues,
    summary: r.summary,
    observations: r.observations.map((o) => ({
      area: o.area,
      note: o.note,
      confidenceLevel: level(o.confidence),
    })),
    posture: {
      assessable: r.posture.assessable,
      notes: r.posture.notes.map((n) => ({ note: n.note, confidenceLevel: level(n.confidence) })),
    },
    trackingSuggestions: r.trackingSuggestions,
    bodyFatEstimate: r.bodyFatEstimate
      ? {
          lowPct: r.bodyFatEstimate.lowPct,
          highPct: r.bodyFatEstimate.highPct,
          confidenceLevel: level(r.bodyFatEstimate.confidence),
        }
      : null,
    overallConfidence: r.overallConfidence === null ? null : level(r.overallConfidence),
    limitations: r.limitations,
    disclaimer: BODY_SCAN_DISCLAIMER,
    photoIds: doc.photoIds.map((id) => id.toHexString()).filter((id) => keptPhotos.has(id)),
    expiresAt: doc.status === 'saved' || !doc.expiresAt ? null : doc.expiresAt.toISOString(),
  };
}

/** Progress photos (of this user) that still exist, so deleted photos drop out of scans. */
async function existingPhotos(db: Db, userId: ObjectId, docs: BodyScanDoc[]): Promise<Set<string>> {
  const ids = docs.flatMap((d) => d.photoIds);
  if (ids.length === 0) return new Set();
  const found = await getCollections(db)
    .progressPhotos.find({ userId, _id: { $in: ids } }, { projection: { _id: 1 } })
    .toArray();
  return new Set(found.map((p) => p._id.toHexString()));
}

async function views(db: Db, userId: ObjectId, docs: BodyScanDoc[]): Promise<BodyScan[]> {
  const kept = await existingPhotos(db, userId, docs);
  return docs.map((d) => toView(d, kept));
}

/** Decodes, checks and strips metadata from each photo before anything else sees it. */
function preparePhotos(photos: BodyScanRequest['photos']) {
  return photos.map((photo) => {
    const bytes = Buffer.from(photo.image.data, 'base64');
    if (bytes.byteLength > BODY_SCAN_IMAGE.maxBytes)
      throw new AppError(
        'PAYLOAD_TOO_LARGE',
        `The ${photo.pose} photo is too large. Send at most ${Math.round(BODY_SCAN_IMAGE.maxBytes / 1000)} KB.`,
      );
    const jpeg = inspectJpeg(bytes);
    const shortEdge = Math.min(jpeg.width ?? 0, jpeg.height ?? 0);
    if (shortEdge < BODY_SCAN_IMAGE.minShortEdge)
      throw new AppError(
        'VALIDATION_ERROR',
        `The ${photo.pose} photo is too small to analyse. Use a photo at least ${BODY_SCAN_IMAGE.minShortEdge} pixels wide.`,
      );
    return { pose: photo.pose, data: jpeg.bytes.toString('base64') };
  });
}

function scanError(error: AiCallError): AppError {
  switch (error.failure) {
    case 'rejected':
      return new AppError(
        'VALIDATION_ERROR',
        "These photos couldn't be analysed. Try again with fitted clothing and good light.",
      );
    case 'timeout':
      return new AppError('AI_UNAVAILABLE', 'The body scan took too long. Try again.');
    case 'rate_limited':
      return new AppError(
        'AI_UNAVAILABLE',
        'The body scanner is busy right now. Try again in a minute.',
      );
    case 'unauthorized':
      return new AppError('AI_UNAVAILABLE', 'Body scanning is temporarily unavailable.');
    default:
      return new AppError(
        'AI_UNAVAILABLE',
        "FITO couldn't analyse these photos right now. Try again.",
      );
  }
}

const isDuplicateKey = (error: unknown) =>
  error instanceof MongoServerError && error.code === 11000;

/** An earlier request with the same id: its result, or a conflict while it is still running. */
async function replay(db: Db, userId: ObjectId, requestId: string): Promise<BodyScan | null> {
  const existing = await getCollections(db).bodyScans.findOne({ userId, requestId });
  if (!existing) return null;
  if (existing.status === 'processing') throw new AppError('CONFLICT', BODY_SCAN_IN_PROGRESS);
  return (await views(db, userId, [existing]))[0] ?? null;
}

/** POST /scans/body. */
export async function scanBody(
  deps: BodyScanDeps,
  userId: ObjectId,
  body: BodyScanRequest,
  now = new Date(),
): Promise<{ scan: BodyScan; replayed: boolean }> {
  const { db, ai } = deps;
  if (!ai) throw new AppError('AI_UNAVAILABLE', BODY_SCAN_NOT_CONFIGURED);

  const user = await activeUser(db, userId);
  if (!user.consents.aiBodyPhotos?.granted) {
    throw new AppError('FORBIDDEN', AI_BODY_CONSENT_REQUIRED, [
      { reason: 'AI_BODY_PHOTOS_CONSENT_REQUIRED' },
    ]);
  }
  const photos = preparePhotos(body.photos);

  const earlier = await replay(db, userId, body.requestId);
  if (earlier) return { scan: earlier, replayed: true };

  const subject = userId.toHexString();
  await enforceRateLimit(db, BODY_SCAN_LIMITS_RULES.scanBurst, subject, now);
  await enforceRateLimit(db, BODY_SCAN_LIMITS_RULES.scanDaily, subject, now);

  const scans = getCollections(db).bodyScans;
  const poses = photos.map((p) => p.pose);
  const placeholderId = new ObjectId();
  try {
    await scans.insertOne({
      _id: placeholderId,
      userId,
      requestId: body.requestId,
      status: 'processing',
      localDate: localDateIn(user.profile?.timeZone ?? 'UTC', now),
      poses,
      photoIds: [],
      expiresAt: new Date(now.getTime() + PROCESSING_TTL_MS),
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    // The same request arrived twice at once: the other one is running it.
    if (!isDuplicateKey(error)) throw error;
    const other = await replay(db, userId, body.requestId);
    if (other) return { scan: other, replayed: true };
    throw new AppError('CONFLICT', BODY_SCAN_IN_PROGRESS);
  }

  const started = performance.now();
  let answer: ModelBodyScan | null = null;
  let usage: { inputTokens?: number; outputTokens?: number } = {};
  let failure: string | null = null;
  let lastError: AiCallError | null = null;
  let attempts = 0;

  try {
    while (attempts < 2 && !answer) {
      attempts += 1;
      try {
        const result = await ai.generateStructured({
          model: deps.model,
          systemInstruction: BODY_SCAN_SYSTEM_INSTRUCTION,
          prompt: BODY_SCAN_PROMPT,
          images: photos.map((p) => ({
            label: `${p.pose[0]?.toUpperCase()}${p.pose.slice(1)} photo`,
            image: { mimeType: 'image/jpeg', data: p.data },
          })),
          schema: BODY_SCAN_RESPONSE_SCHEMA,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          thinkingLevel: 'low',
          timeoutMs: AI_TIMEOUT_MS,
        });
        usage = result.usage;
        const parsed = modelBodyScanSchema.safeParse(result.value);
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
        if (error.failure === 'unauthorized')
          getLogger().error('Gemini refused the API key or project', {
            httpStatus: error.httpStatus,
          });
      }
      if (failure && !RETRYABLE.has(failure)) break;
    }
  } catch (error) {
    await scans.deleteOne({ _id: placeholderId });
    throw error;
  }

  // Metadata only: never the photos, the prompt or the answer.
  const audit: Omit<AiRequestDoc, '_id'> = {
    userId,
    feature: 'body_scan',
    model: deps.model,
    promptVersion: BODY_SCAN_PROMPT_VERSION,
    status: answer ? 'success' : failure === 'schema' ? 'validation_failed' : 'error',
    attempts,
    latencyMs: Math.round(performance.now() - started),
    ...(usage.inputTokens !== undefined ? { inputTokens: usage.inputTokens } : {}),
    ...(usage.outputTokens !== undefined ? { outputTokens: usage.outputTokens } : {}),
    ...(failure ? { errorCode: failure } : {}),
    createdAt: now,
  };
  const { insertedId: aiRequestId } = await getCollections(db).aiRequests.insertOne({
    _id: new ObjectId(),
    ...audit,
  });

  if (!answer) {
    // Free the request id so the app can retry the same photos.
    await scans.deleteOne({ _id: placeholderId });
    throw scanError(lastError ?? new AiCallError('upstream', 'No answer'));
  }

  const updated = await scans.findOneAndUpdate(
    { _id: placeholderId, userId },
    {
      $set: {
        status: 'draft',
        result: sanitiseBodyScan(answer, poses),
        model: deps.model,
        promptVersion: BODY_SCAN_PROMPT_VERSION,
        aiRequestId,
        expiresAt: new Date(now.getTime() + BODY_SCAN_DRAFT_TTL_MS),
        updatedAt: new Date(),
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw new AppError('AI_UNAVAILABLE', "FITO couldn't keep this result. Try again.");
  return { scan: toView(updated, new Set()), replayed: false };
}

async function ownScan(db: Db, userId: ObjectId, scanId: ObjectId): Promise<BodyScanDoc> {
  const doc = await getCollections(db).bodyScans.findOne({
    _id: scanId,
    userId,
    status: { $in: ['draft', 'saved'] },
  });
  if (!doc) throw new AppError('NOT_FOUND', BODY_SCAN_NOT_FOUND);
  return doc;
}

/** POST /scans/body/:id/save. Saving again just updates the linked photos. */
export async function saveBodyScan(
  db: Db,
  userId: ObjectId,
  scanId: ObjectId,
  body: SaveBodyScanRequest,
  now = new Date(),
): Promise<BodyScan> {
  await activeUser(db, userId);
  await enforceRateLimit(db, BODY_SCAN_LIMITS_RULES.write, userId.toHexString(), now);
  const doc = await ownScan(db, userId, scanId);
  if (!doc.result?.analysable) throw new AppError('CONFLICT', BODY_SCAN_NOT_SAVEABLE);

  const photoIds = [...new Set(body.photoIds)].map((id) => new ObjectId(id));
  if (photoIds.length > 0) {
    // Only the user's own photos can be linked.
    const owned = await getCollections(db).progressPhotos.countDocuments({
      userId,
      _id: { $in: photoIds },
    });
    if (owned !== photoIds.length)
      throw new AppError('NOT_FOUND', 'One of those photos is no longer in your timeline.');
  }
  const saved = await getCollections(db).bodyScans.findOneAndUpdate(
    { _id: doc._id, userId },
    {
      $set: { status: 'saved', photoIds, savedAt: doc.savedAt ?? now, updatedAt: now },
      $unset: { expiresAt: '' },
    },
    { returnDocument: 'after' },
  );
  if (!saved) throw new AppError('NOT_FOUND', BODY_SCAN_NOT_FOUND);
  return (await views(db, userId, [saved]))[0] as BodyScan;
}

/** GET /scans/body?cursor=: saved scans, newest first. */
export async function listBodyScans(
  db: Db,
  userId: ObjectId,
  cursor?: string,
): Promise<BodyScanList> {
  await activeUser(db, userId);
  const filter: Filter<BodyScanDoc> = { userId, status: 'saved' };
  if (cursor) filter._id = { $lt: new ObjectId(cursor) };
  const size = BODY_SCAN_LIMITS.pageSize;
  const page = await getCollections(db)
    .bodyScans.find(filter)
    // Ids grow with creation time, so the id cursor and this order agree.
    .sort({ _id: -1 })
    .limit(size + 1)
    .toArray();
  const items = page.slice(0, size);
  const last = items.at(-1);
  return {
    scans: await views(db, userId, items),
    nextCursor: page.length > size && last ? last._id.toHexString() : null,
  };
}

/** GET /scans/body/:id: a draft or saved scan of the user's own. */
export async function getBodyScan(db: Db, userId: ObjectId, scanId: ObjectId): Promise<BodyScan> {
  await activeUser(db, userId);
  const doc = await ownScan(db, userId, scanId);
  return (await views(db, userId, [doc]))[0] as BodyScan;
}

/**
 * DELETE /scans/body/:id: removes the result. Progress photos kept with it stay in the photo
 * timeline, where they are managed (and deleted) on their own.
 */
export async function deleteBodyScan(
  db: Db,
  userId: ObjectId,
  scanId: ObjectId,
  now = new Date(),
): Promise<void> {
  await activeUser(db, userId);
  await enforceRateLimit(db, BODY_SCAN_LIMITS_RULES.write, userId.toHexString(), now);
  const { deletedCount } = await getCollections(db).bodyScans.deleteOne({
    _id: scanId,
    userId,
    status: { $in: ['draft', 'saved'] },
  });
  if (deletedCount === 0) throw new AppError('NOT_FOUND', BODY_SCAN_NOT_FOUND);
}

/** AI consent withdrawn: unsaved results go; saved history stays until the user deletes it. */
export async function deleteBodyScanDrafts(db: Db, userId: ObjectId): Promise<number> {
  const { deletedCount } = await getCollections(db).bodyScans.deleteMany({
    userId,
    status: { $in: ['draft', 'processing'] },
  });
  return deletedCount;
}
