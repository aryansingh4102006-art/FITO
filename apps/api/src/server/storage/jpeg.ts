/**
 * Minimal JPEG handling for private photos, with no image library: checks the file really is a
 * JPEG, reads its pixel size, and removes metadata segments (EXIF/GPS, XMP, comments, maker
 * data) before the bytes are stored. The app already re-encodes photos, which drops metadata;
 * this is the server-side guarantee in case a client does not.
 */
import { AppError } from '@/server/http/errors';

export interface InspectedJpeg {
  bytes: Buffer;
  width: number | null;
  height: number | null;
}

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const APP0 = 0xe0; // JFIF header: kept
const APP2 = 0xe2; // ICC colour profile: kept, so colours render correctly
const COM = 0xfe;

/** Start-of-frame markers that carry the image size (not DHT 0xC4, JPG 0xC8 or DAC 0xCC). */
const isFrameMarker = (m: number) =>
  m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
/** Markers with no length field. */
const isStandalone = (m: number) => m === 0x01 || (m >= 0xd0 && m <= 0xd7);

const invalid = () => new AppError('VALIDATION_ERROR', 'The photo must be a JPEG image.');

/**
 * Parses the header segments up to the start of scan. Drops APP1..APP15 (except ICC) and COM
 * segments, keeps everything else byte for byte, and returns the cleaned file.
 */
export function inspectJpeg(input: Buffer): InspectedJpeg {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== SOI) throw invalid();
  const kept: Buffer[] = [input.subarray(0, 2)];
  let width: number | null = null;
  let height: number | null = null;
  let offset = 2;

  while (offset < input.length) {
    if (input[offset] !== 0xff) throw invalid();
    // Fill bytes (0xFF padding) may precede a marker.
    let markerAt = offset;
    while (input[markerAt + 1] === 0xff) markerAt += 1;
    const marker = input[markerAt + 1];
    if (marker === undefined) throw invalid();
    if (marker === EOI) throw invalid(); // no image data
    if (isStandalone(marker)) {
      kept.push(input.subarray(offset, markerAt + 2));
      offset = markerAt + 2;
      continue;
    }
    if (markerAt + 4 > input.length) throw invalid();
    const length = input.readUInt16BE(markerAt + 2);
    if (length < 2) throw invalid();
    const end = markerAt + 2 + length;
    if (end > input.length) throw invalid();

    if (marker === SOS) {
      // Entropy-coded data follows until the end of the file: keep all of it.
      kept.push(input.subarray(offset));
      if (width === null) throw invalid();
      return { bytes: Buffer.concat(kept), width, height };
    }
    if (isFrameMarker(marker) && length >= 7) {
      height = input.readUInt16BE(markerAt + 5) || null;
      width = input.readUInt16BE(markerAt + 7) || null;
    }
    const metadata = (marker > APP0 && marker <= 0xef && marker !== APP2) || marker === COM;
    if (!metadata) kept.push(input.subarray(offset, end));
    offset = end;
  }
  throw invalid();
}
