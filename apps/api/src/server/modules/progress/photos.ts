/**
 * Private progress photos (ARCHITECTURE.md §6, §8). Each photo needs the `storeBodyPhotos`
 * consent, is checked to be a real JPEG with its metadata stripped, and is stored encrypted (see
 * server/storage/media-store.ts). Images are only ever returned to their owner, through an
 * authenticated request, with `Cache-Control: no-store`. There are no public or signed URLs.
 * Withdrawing the consent deletes every photo.
 */
import {
  addLocalDays,
  localDateIn,
  PROGRESS_PHOTO_LIMITS,
  type PhotoPose,
  type PhotoVariant,
  type ProgressPhoto,
  type ProgressPhotoImage,
  type ProgressPhotoList,
  type UploadProgressPhotoRequest,
} from '@fito/shared';
import { ObjectId, type Db, type Filter } from 'mongodb';
import { getEnv } from '@/server/config/env';
import { getCollections, type ProgressPhotoDoc, type UserDoc } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { findUserById } from '@/server/modules/users/repository';
import { inspectJpeg } from '@/server/storage/jpeg';
import { createEncryptedMongoStore, type MediaStore } from '@/server/storage/media-store';

export const PHOTO_LIMITS = {
  upload: { name: 'progress-photo-upload:user', limit: 30, windowSeconds: 60 * 60 },
  read: { name: 'progress-photo-read:user', limit: 600, windowSeconds: 15 * 60 },
  write: { name: 'progress-photo-write:user', limit: 120, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

export const PHOTO_CONSENT_REQUIRED = 'Allow FITO to keep your progress photos before adding one.';
export const PHOTO_NOT_FOUND = 'That photo is no longer in your timeline.';
export const PHOTO_STORAGE_UNAVAILABLE =
  "Photo storage isn't set up on this server yet, so nothing was saved.";

async function activeUser(db: Db, userId: ObjectId): Promise<UserDoc> {
  const user = await findUserById(db, userId);
  if (!user || user.status !== 'active')
    throw new AppError('UNAUTHENTICATED', 'Your session has ended. Sign in again.');
  return user;
}

/** The encrypted store, or a 503 when no encryption key is configured. */
function mediaStore(db: Db): MediaStore {
  const media = getEnv().media;
  if (!media) throw new AppError('SERVICE_UNAVAILABLE', PHOTO_STORAGE_UNAVAILABLE);
  return createEncryptedMongoStore(db, media.encryptionKey);
}

function toView(doc: ProgressPhotoDoc): ProgressPhoto {
  return {
    id: doc._id.toHexString(),
    pose: doc.pose,
    localDate: doc.localDate,
    createdAt: doc.createdAt.toISOString(),
    width: doc.width ?? null,
    height: doc.height ?? null,
  };
}

function decodeJpeg(data: string, maxBytes: number, what: string) {
  const bytes = Buffer.from(data, 'base64');
  if (bytes.byteLength > maxBytes)
    throw new AppError(
      'PAYLOAD_TOO_LARGE',
      `The ${what} is too large. Send at most ${Math.round(maxBytes / 1000)} KB.`,
    );
  return inspectJpeg(bytes);
}

/** Checks a day is not in the future and not before the backfill window (user's time zone). */
export function checkLocalDate(user: UserDoc, localDate: string, backfillDays: number, now: Date) {
  const today = localDateIn(user.profile?.timeZone ?? 'UTC', now);
  if (localDate > today) throw new AppError('VALIDATION_ERROR', 'That day is in the future.');
  if (localDate < addLocalDays(today, -backfillDays))
    throw new AppError('VALIDATION_ERROR', 'That day is too far back.');
}

/** POST /progress-photos. */
export async function uploadProgressPhoto(
  db: Db,
  userId: ObjectId,
  body: UploadProgressPhotoRequest,
  now = new Date(),
): Promise<ProgressPhoto> {
  const user = await activeUser(db, userId);
  if (!user.consents.storeBodyPhotos?.granted)
    throw new AppError('FORBIDDEN', PHOTO_CONSENT_REQUIRED);
  const store = mediaStore(db);
  await enforceRateLimit(db, PHOTO_LIMITS.upload, userId.toHexString(), now);
  checkLocalDate(user, body.localDate, PROGRESS_PHOTO_LIMITS.backfillDays, now);

  const photos = getCollections(db).progressPhotos;
  if ((await photos.countDocuments({ userId })) >= PROGRESS_PHOTO_LIMITS.maxPhotos)
    throw new AppError(
      'CONFLICT',
      `You can keep up to ${PROGRESS_PHOTO_LIMITS.maxPhotos} photos. Delete some to add more.`,
    );

  const full = decodeJpeg(body.image.data, PROGRESS_PHOTO_LIMITS.maxBytes, 'photo');
  const thumb = decodeJpeg(body.thumbnail.data, PROGRESS_PHOTO_LIMITS.thumbMaxBytes, 'thumbnail');

  const fullMediaId = await store.put(userId, 'progress_photo', full.bytes, now);
  let thumbMediaId: ObjectId;
  try {
    thumbMediaId = await store.put(userId, 'progress_photo_thumb', thumb.bytes, now);
  } catch (error) {
    await store.delete(userId, [fullMediaId]);
    throw error;
  }
  const doc: ProgressPhotoDoc = {
    _id: new ObjectId(),
    userId,
    pose: body.pose,
    localDate: body.localDate,
    fullMediaId,
    thumbMediaId,
    ...(full.width ? { width: full.width } : {}),
    ...(full.height ? { height: full.height } : {}),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await photos.insertOne(doc);
  } catch (error) {
    await store.delete(userId, [fullMediaId, thumbMediaId]);
    throw error;
  }
  return toView(doc);
}

const encodeCursor = (doc: ProgressPhotoDoc) => `${doc.localDate}_${doc._id.toHexString()}`;

/** GET /progress-photos?cursor=&pose=: the timeline, newest day first. Metadata only. */
export async function listProgressPhotos(
  db: Db,
  userId: ObjectId,
  query: { cursor?: string; pose?: PhotoPose },
): Promise<ProgressPhotoList> {
  await activeUser(db, userId);
  const photos = getCollections(db).progressPhotos;
  const filter: Filter<ProgressPhotoDoc> = { userId };
  if (query.pose) filter.pose = query.pose;
  if (query.cursor) {
    const [localDate = '', id = ''] = query.cursor.split('_');
    const before = new ObjectId(id);
    filter.$or = [{ localDate: { $lt: localDate } }, { localDate, _id: { $lt: before } }];
  }
  const size = PROGRESS_PHOTO_LIMITS.pageSize;
  const [page, total] = await Promise.all([
    photos
      .find(filter)
      .sort({ localDate: -1, _id: -1 })
      .limit(size + 1)
      .toArray(),
    photos.countDocuments({ userId }),
  ]);
  const items = page.slice(0, size);
  const last = items.at(-1);
  return {
    photos: items.map(toView),
    nextCursor: page.length > size && last ? encodeCursor(last) : null,
    total,
  };
}

/** GET /progress-photos/:id/image?variant=: the decrypted image, for its owner only. */
export async function getProgressPhotoImage(
  db: Db,
  userId: ObjectId,
  photoId: ObjectId,
  variant: PhotoVariant,
  now = new Date(),
): Promise<ProgressPhotoImage> {
  await activeUser(db, userId);
  await enforceRateLimit(db, PHOTO_LIMITS.read, userId.toHexString(), now);
  const doc = await getCollections(db).progressPhotos.findOne({ _id: photoId, userId });
  if (!doc) throw new AppError('NOT_FOUND', PHOTO_NOT_FOUND);
  const store = mediaStore(db);
  let bytes: Buffer | null;
  try {
    bytes = await store.get(userId, variant === 'full' ? doc.fullMediaId : doc.thumbMediaId);
  } catch {
    // Wrong key or tampered data: never return anything, and never say more than that.
    throw new AppError('SERVICE_UNAVAILABLE', "This photo can't be opened right now.");
  }
  if (!bytes) throw new AppError('NOT_FOUND', PHOTO_NOT_FOUND);
  return {
    id: doc._id.toHexString(),
    variant,
    mimeType: 'image/jpeg',
    data: bytes.toString('base64'),
  };
}

/** DELETE /progress-photos/:id: removes the photo and both encrypted images. */
export async function deleteProgressPhoto(
  db: Db,
  userId: ObjectId,
  photoId: ObjectId,
  now = new Date(),
): Promise<void> {
  await activeUser(db, userId);
  await enforceRateLimit(db, PHOTO_LIMITS.write, userId.toHexString(), now);
  const doc = await getCollections(db).progressPhotos.findOneAndDelete({ _id: photoId, userId });
  if (!doc) throw new AppError('NOT_FOUND', PHOTO_NOT_FOUND);
  await getCollections(db).mediaObjects.deleteMany({
    userId,
    _id: { $in: [doc.fullMediaId, doc.thumbMediaId] },
  });
}

/**
 * Deletes every progress photo of a user (consent withdrawn). Works without the encryption key:
 * deleting never needs to read the images.
 */
export async function deleteAllProgressPhotos(db: Db, userId: ObjectId): Promise<number> {
  const { progressPhotos, mediaObjects } = getCollections(db);
  const { deletedCount } = await progressPhotos.deleteMany({ userId });
  await mediaObjects.deleteMany({
    userId,
    kind: { $in: ['progress_photo', 'progress_photo_thumb'] },
  });
  return deletedCount;
}

/** Dates of the user's photos, oldest first (achievements). */
export async function photoDates(db: Db, userId: ObjectId): Promise<string[]> {
  const docs = await getCollections(db)
    .progressPhotos.find({ userId }, { projection: { localDate: 1 } })
    .sort({ localDate: 1 })
    .toArray();
  return docs.map((d) => d.localDate);
}
