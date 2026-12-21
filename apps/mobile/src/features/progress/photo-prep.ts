/**
 * Prepares a progress photo for upload: re-encoded as JPEG (which drops the original file's
 * metadata, such as GPS location) at two sizes, a 1440 px image and a 360 px thumbnail for the
 * timeline. Only pixels leave the phone; the server strips any metadata again and encrypts both.
 */
import { PROGRESS_PHOTO_LIMITS, type UploadProgressPhotoRequest } from '@fito/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export interface PickedImage {
  uri: string;
  width: number;
  height: number;
}

async function encode(photo: PickedImage, longEdge: number, compress: number) {
  const context = ImageManipulator.manipulate(photo.uri);
  const landscape = photo.width >= photo.height;
  const current = Math.max(photo.width, photo.height);
  if (current === 0 || current > longEdge)
    context.resize(
      landscape ? { width: longEdge, height: null } : { width: null, height: longEdge },
    );
  const rendered = await context.renderAsync();
  return rendered.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
}

async function fit(photo: PickedImage, attempts: [number, number][], maxBase64: number) {
  for (const [edge, compress] of attempts) {
    const result = await encode(photo, edge, compress);
    if (result.base64 && result.base64.length <= maxBase64) return result.base64;
  }
  return null;
}

export class PhotoTooLargeError extends Error {
  constructor() {
    super('This photo is too large to save. Try another one.');
    this.name = 'PhotoTooLargeError';
  }
}

export async function preparePhoto(
  photo: PickedImage,
): Promise<Pick<UploadProgressPhotoRequest, 'image' | 'thumbnail'>> {
  const full = await fit(
    photo,
    [
      [1440, 0.8],
      [1200, 0.65],
      [1024, 0.55],
    ],
    PROGRESS_PHOTO_LIMITS.maxBase64Length,
  );
  const thumb = await fit(
    photo,
    [
      [360, 0.7],
      [300, 0.55],
    ],
    PROGRESS_PHOTO_LIMITS.thumbMaxBase64Length,
  );
  if (!full || !thumb) throw new PhotoTooLargeError();
  return {
    image: { mimeType: 'image/jpeg', data: full },
    thumbnail: { mimeType: 'image/jpeg', data: thumb },
  };
}
