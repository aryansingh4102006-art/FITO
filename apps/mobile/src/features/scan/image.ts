/**
 * Prepares a meal photo for upload (ARCHITECTURE.md §6): downscaled so the long edge is at most
 * 1280 px and re-encoded as JPEG, which keeps uploads small (usually 150 to 400 KB) and drops the
 * original file's metadata such as GPS location. Only the pixels are sent.
 */
import { FOOD_SCAN_IMAGE, type FoodScanRequest } from '@fito/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export interface PickedPhoto {
  uri: string;
  width: number;
  height: number;
}

export interface PreparedPhoto {
  /** Local file for the preview. */
  uri: string;
  image: FoodScanRequest['image'];
}

const LONG_EDGE = 1280;
const SMALLER_EDGE = 960;

async function encode(photo: PickedPhoto, longEdge: number, compress: number) {
  const context = ImageManipulator.manipulate(photo.uri);
  const landscape = photo.width >= photo.height;
  const current = Math.max(photo.width, photo.height);
  // Width and height can be 0 when unknown; then scale by width, which keeps the aspect ratio.
  if (current === 0 || current > longEdge) {
    context.resize(
      landscape ? { width: longEdge, height: null } : { width: null, height: longEdge },
    );
  }
  const rendered = await context.renderAsync();
  return rendered.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
}

export class PhotoTooLargeError extends Error {
  constructor() {
    super('This photo is too large to analyse. Try another one.');
    this.name = 'PhotoTooLargeError';
  }
}

export async function preparePhoto(photo: PickedPhoto): Promise<PreparedPhoto> {
  let result = await encode(photo, LONG_EDGE, 0.72);
  if (!result.base64 || result.base64.length > FOOD_SCAN_IMAGE.maxBase64Length) {
    result = await encode(photo, SMALLER_EDGE, 0.55);
  }
  const data = result.base64;
  if (!data || data.length > FOOD_SCAN_IMAGE.maxBase64Length) throw new PhotoTooLargeError();
  return { uri: result.uri, image: { mimeType: 'image/jpeg', data } };
}
