/**
 * Checks a scan photo before it goes anywhere: decoded size, and that the bytes really are the
 * declared image type (magic numbers), so arbitrary files cannot be relayed to the AI provider.
 */
import { FOOD_SCAN_IMAGE, type FoodScanRequest } from '@fito/shared';
import { AppError } from '@/server/http/errors';

type MimeType = FoodScanRequest['image']['mimeType'];

const startsWith = (bytes: Buffer, signature: number[], offset = 0) =>
  signature.every((byte, i) => bytes[offset + i] === byte);

/** The image type the bytes actually contain, or null. */
export function sniffImageType(bytes: Buffer): MimeType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  // RIFF....WEBP
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return 'image/webp';
  return null;
}

/** Validates the decoded photo. Returns its size in bytes. */
export function validateScanImage(image: FoodScanRequest['image']): number {
  const bytes = Buffer.from(image.data, 'base64');
  if (bytes.byteLength > FOOD_SCAN_IMAGE.maxBytes) {
    throw new AppError(
      'PAYLOAD_TOO_LARGE',
      `The photo is too large. Send at most ${Math.round(FOOD_SCAN_IMAGE.maxBytes / 1000)} KB.`,
    );
  }
  const actual = sniffImageType(bytes);
  if (!actual) {
    throw new AppError('VALIDATION_ERROR', 'The photo must be a JPEG, PNG or WebP image.');
  }
  if (actual !== image.mimeType) {
    throw new AppError('VALIDATION_ERROR', 'The photo type does not match its contents.');
  }
  return bytes.byteLength;
}
