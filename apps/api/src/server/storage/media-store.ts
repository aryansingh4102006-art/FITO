/**
 * Private image storage (ARCHITECTURE.md §6, decided December 2026 for progress photos).
 *
 * Images are encrypted with AES-256-GCM under MEDIA_ENCRYPTION_KEY before they reach the
 * database, so a database export, backup or leaked connection string alone never reveals a
 * photo. The owner's id and the object's id are authenticated data: ciphertext moved to another
 * user or object fails to decrypt instead of showing someone else's picture. There are no URLs,
 * public or signed: bytes leave only through the owner's authenticated photo endpoints.
 *
 * The store sits behind this small interface so that moving to an object store (R2, S3, GCS)
 * later changes one module, not the photo feature.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Binary, ObjectId, type Db } from 'mongodb';
import { getCollections, type MediaObjectDoc } from '@/server/db/collections';

export type MediaKind = MediaObjectDoc['kind'];

export interface MediaStore {
  put(userId: ObjectId, kind: MediaKind, bytes: Buffer, now: Date): Promise<ObjectId>;
  /** The decrypted bytes, or null when the object is missing or not the user's. */
  get(userId: ObjectId, mediaId: ObjectId): Promise<Buffer | null>;
  delete(userId: ObjectId, mediaIds: ObjectId[]): Promise<void>;
  deleteAll(userId: ObjectId, kinds: MediaKind[]): Promise<number>;
}

const aad = (userId: ObjectId, mediaId: ObjectId) =>
  Buffer.from(`fito-media:v1:${userId.toHexString()}:${mediaId.toHexString()}`);

export function encrypt(key: Buffer, plaintext: Buffer, associated: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(associated);
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { iv, data, tag: cipher.getAuthTag() };
}

/** Throws when the key, the associated data or the ciphertext do not match. */
export function decrypt(
  key: Buffer,
  sealed: { iv: Buffer; data: Buffer; tag: Buffer },
  associated: Buffer,
): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.iv);
  decipher.setAAD(associated);
  decipher.setAuthTag(sealed.tag);
  return Buffer.concat([decipher.update(sealed.data), decipher.final()]);
}

const bytesOf = (b: Binary) => Buffer.from(b.buffer);

/** Encrypted objects in the `media_objects` collection. */
export function createEncryptedMongoStore(db: Db, key: Buffer): MediaStore {
  const objects = () => getCollections(db).mediaObjects;
  return {
    async put(userId, kind, bytes, now) {
      const _id = new ObjectId();
      const sealed = encrypt(key, bytes, aad(userId, _id));
      await objects().insertOne({
        _id,
        userId,
        kind,
        contentType: 'image/jpeg',
        bytes: bytes.byteLength,
        iv: new Binary(sealed.iv),
        tag: new Binary(sealed.tag),
        data: new Binary(sealed.data),
        keyVersion: 1,
        createdAt: now,
      });
      return _id;
    },

    async get(userId, mediaId) {
      const doc = await objects().findOne({ _id: mediaId, userId });
      if (!doc) return null;
      return decrypt(
        key,
        { iv: bytesOf(doc.iv), tag: bytesOf(doc.tag), data: bytesOf(doc.data) },
        aad(userId, mediaId),
      );
    },

    async delete(userId, mediaIds) {
      if (mediaIds.length === 0) return;
      await objects().deleteMany({ userId, _id: { $in: mediaIds } });
    },

    async deleteAll(userId, kinds) {
      const { deletedCount } = await objects().deleteMany({ userId, kind: { $in: kinds } });
      return deletedCount;
    },
  };
}
