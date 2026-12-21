/**
 * Body photos on the phone: the checks that can honestly be made on the device (orientation and
 * resolution), the re-encoding before upload, and the request id that makes a retry safe.
 *
 * Lighting, framing and whether a whole body is visible can't be judged reliably here without a
 * pose model, so the server's AI reports those (as quality issues) instead of the app guessing.
 */
import { BODY_SCAN_IMAGE, type BodyScanRequest, type PhotoPose } from '@fito/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export interface BodyPhoto {
  uri: string;
  width: number;
  height: number;
}

export type LocalPhotoIssue = 'landscape' | 'low_resolution';

export const LOCAL_ISSUE_COPY: Record<LocalPhotoIssue, string> = {
  landscape: 'Hold the phone upright so your body fits from neck to feet.',
  low_resolution: 'This photo is too small to analyse. Take a new one or use a larger photo.',
};

/** Issues the app can see for itself. Unknown sizes (0) are left to the server. */
export function checkPhoto(photo: BodyPhoto): LocalPhotoIssue[] {
  const issues: LocalPhotoIssue[] = [];
  if (photo.width === 0 || photo.height === 0) return issues;
  if (photo.width > photo.height * 1.05) issues.push('landscape');
  if (Math.min(photo.width, photo.height) < BODY_SCAN_IMAGE.minShortEdge)
    issues.push('low_resolution');
  return issues;
}

/** Only a too-small photo blocks analysis: a sideways one is still worth a try. */
export const blocksAnalysis = (issues: LocalPhotoIssue[]) => issues.includes('low_resolution');

export class BodyPhotoTooLargeError extends Error {
  constructor() {
    super('This photo is too large to analyse. Try another one.');
    this.name = 'BodyPhotoTooLargeError';
  }
}

async function encode(photo: BodyPhoto, longEdge: number, compress: number) {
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

/**
 * Re-encoded as JPEG with the long edge at most 1280 px: this drops the original file's
 * metadata (such as GPS location) and keeps each photo under the API's size limit.
 */
export async function prepareBodyPhoto(
  photo: BodyPhoto,
): Promise<BodyScanRequest['photos'][number]['image']> {
  for (const [edge, compress] of [
    [1280, 0.75],
    [1080, 0.6],
  ] as const) {
    const result = await encode(photo, edge, compress);
    if (result.base64 && result.base64.length <= BODY_SCAN_IMAGE.maxBase64Length)
      return { mimeType: 'image/jpeg', data: result.base64 };
  }
  throw new BodyPhotoTooLargeError();
}

/** A UUID v4. Not a secret: it only lets the server recognise a retried request. */
export function newRequestId(): string {
  const bytes = new Uint8Array(16);
  const cryptoApi = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => void } })
    .crypto;
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Positioning instructions for each pose, shown on the guide and the camera. */
export const POSE_GUIDE: Record<PhotoPose, { title: string; steps: string[] }> = {
  front: {
    title: 'Front',
    steps: [
      'Face the camera, feet hip-width apart',
      'Arms relaxed, slightly away from your sides',
      'Neck to feet in the frame: your face can stay out of shot',
    ],
  },
  side: {
    title: 'Side',
    steps: [
      'Turn 90° so your shoulder faces the camera',
      'Stand tall and look straight ahead',
      'Arms relaxed by your sides',
    ],
  },
  back: {
    title: 'Back',
    steps: [
      'Turn your back to the camera',
      'Feet hip-width apart, arms slightly out',
      'Keep your head level',
    ],
  },
};

/** General tips for consistent, readable photos. */
export const CAPTURE_TIPS = [
  { title: 'Light', text: 'Even light from the front. Avoid a bright window behind you.' },
  { title: 'Distance', text: 'About 2 to 3 metres away, with the phone at waist height.' },
  { title: 'Visibility', text: 'Fitted clothing, a plain background and nobody else in frame.' },
] as const;
