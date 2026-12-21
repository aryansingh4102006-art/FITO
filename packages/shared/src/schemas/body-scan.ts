/**
 * AI Body Scanner (ARCHITECTURE.md §4, §5; DATABASE_SCHEMA.md `body_scans`).
 *
 * The app sends one to three photos (front, side, back) for one analysis. They are passed to the
 * AI provider for that request only and never stored by this endpoint. The answer is a set of
 * visual observations with confidence levels and limitations: never a measurement, never a
 * diagnosis. A body-fat figure, when given at all, is a wide range labelled as a visual estimate.
 */
import { z } from 'zod';
import { confidenceLevelSchema } from './food';
import { photoPoseSchema, type PhotoPose } from './progress';

/** Policy version recorded with the AI body-photo consent. Bump when the wording changes. */
export const AI_BODY_PHOTOS_POLICY_VERSION = '2026-12';
export const BODY_SCAN_DISCLAIMER_VERSION = '2026-12';

export const BODY_SCAN_DISCLAIMER =
  'These are AI observations from ordinary photos, not measurements and not medical advice. Lighting, pose, clothing and camera angle change how a body looks. Any body-fat figure is a rough visual range: only methods like DEXA can measure it. Talk to a doctor about health concerns.';

/**
 * Photo limits. The app re-encodes each photo as JPEG at about 1280 px on the long edge (usually
 * 150 to 500 KB), which also drops metadata such as GPS location.
 */
export const BODY_SCAN_IMAGE = {
  maxBytes: 1_000_000,
  /** Base64 length of `maxBytes`. */
  maxBase64Length: 1_340_000,
  /** The app refuses smaller photos before sending: too little detail to say anything useful. */
  minShortEdge: 480,
} as const;

export const BODY_SCAN_LIMITS = {
  photosMax: 3,
  textMax: 240,
  observationsMax: 8,
  postureNotesMax: 4,
  suggestionsMax: 5,
  limitationsMax: 5,
  pageSize: 20,
  /** A body-fat range is never narrower than this many percentage points. */
  bodyFatMinWidth: 5,
  bodyFatMin: 3,
  bodyFatMax: 60,
} as const;

export const BODY_AREAS = [
  'overall',
  'shoulders',
  'chest',
  'arms',
  'back',
  'core',
  'glutes',
  'legs',
] as const;
export const bodyAreaSchema = z.enum(BODY_AREAS);
export type BodyArea = z.infer<typeof bodyAreaSchema>;

export const BODY_AREA_LABELS: Record<BodyArea, string> = {
  overall: 'Overall',
  shoulders: 'Shoulders',
  chest: 'Chest',
  arms: 'Arms',
  back: 'Back',
  core: 'Core',
  glutes: 'Glutes',
  legs: 'Legs',
};

export const PHOTO_QUALITY_ISSUES = [
  'no_person',
  'multiple_people',
  'too_dark',
  'too_bright',
  'blurry',
  'too_close',
  'not_full_body',
  'obstructed',
  'unusual_angle',
] as const;
export const photoQualityIssueSchema = z.enum(PHOTO_QUALITY_ISSUES);
export type PhotoQualityIssue = z.infer<typeof photoQualityIssueSchema>;

/** What each quality problem means, and how to fix it on a retake. */
export const PHOTO_QUALITY_COPY: Record<PhotoQualityIssue, { title: string; tip: string }> = {
  no_person: { title: 'No person found', tip: 'Make sure your body is in the frame.' },
  multiple_people: {
    title: 'More than one person',
    tip: 'Only you should be in the photo.',
  },
  too_dark: { title: 'Too dark', tip: 'Face a window or turn on more lights.' },
  too_bright: {
    title: 'Too bright',
    tip: 'Avoid strong light behind you or direct sun on the lens.',
  },
  blurry: {
    title: 'Blurry',
    tip: 'Hold the phone still, or use the timer with the phone propped up.',
  },
  too_close: { title: 'Too close', tip: 'Step back until your body fits inside the guide.' },
  not_full_body: {
    title: 'Body cut off',
    tip: 'Keep shoulders to knees (or feet) inside the guide.',
  },
  obstructed: {
    title: 'Body hidden',
    tip: 'Loose clothing, arms or objects cover too much. Wear fitted clothing.',
  },
  unusual_angle: {
    title: 'Angled camera',
    tip: 'Hold the phone upright at chest height, square to your body.',
  },
};

const base64 = (max: number) =>
  z
    .string()
    .min(100, 'The photo is empty.')
    .max(max, 'The photo is too large.')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'The photo must be base64 encoded.');

/** POST /scans/body. `requestId` makes retries safe: the same id never runs a second analysis. */
export const bodyScanRequestSchema = z.object({
  requestId: z.uuid('Send a request id.'),
  photos: z
    .array(
      z.object({
        pose: photoPoseSchema,
        image: z.object({
          mimeType: z.literal('image/jpeg'),
          data: base64(BODY_SCAN_IMAGE.maxBase64Length),
        }),
      }),
    )
    .min(1, 'Add at least one photo.')
    .max(BODY_SCAN_LIMITS.photosMax, 'Send at most one front, side and back photo.')
    .refine(
      (photos) => new Set(photos.map((p) => p.pose)).size === photos.length,
      'Send each pose once.',
    ),
});
export type BodyScanRequest = z.infer<typeof bodyScanRequestSchema>;

const noteSchema = z.object({ note: z.string(), confidenceLevel: confidenceLevelSchema });

export const bodyScanSchema = z.object({
  id: z.string(),
  /** A draft expires unless saved to the user's history. */
  status: z.enum(['draft', 'saved']),
  createdAt: z.iso.datetime(),
  /** The day of the scan in the user's time zone. */
  localDate: z.iso.date(),
  poses: z.array(photoPoseSchema),
  /** False when the photos could not be read well enough to say anything (see qualityIssues). */
  analysable: z.boolean(),
  qualityIssues: z.array(
    z.object({ pose: photoPoseSchema.nullable(), issue: photoQualityIssueSchema }),
  ),
  summary: z.string().nullable(),
  observations: z.array(
    z.object({
      area: bodyAreaSchema,
      note: z.string(),
      confidenceLevel: confidenceLevelSchema,
    }),
  ),
  posture: z.object({ assessable: z.boolean(), notes: z.array(noteSchema) }),
  trackingSuggestions: z.array(z.string()),
  /** A rough visual range, or null when it can't be judged sensibly. Never a single figure. */
  bodyFatEstimate: z
    .object({
      lowPct: z.number().int(),
      highPct: z.number().int(),
      confidenceLevel: confidenceLevelSchema,
    })
    .nullable(),
  overallConfidence: confidenceLevelSchema.nullable(),
  limitations: z.array(z.string()),
  disclaimer: z.string(),
  /** Progress photos the user chose to keep with this scan (deleted ones drop out). */
  photoIds: z.array(z.string()),
  expiresAt: z.iso.datetime().nullable(),
});
export type BodyScan = z.infer<typeof bodyScanSchema>;

export const bodyScanListSchema = z.object({
  scans: z.array(bodyScanSchema),
  nextCursor: z.string().nullable(),
});
export type BodyScanList = z.infer<typeof bodyScanListSchema>;

/** POST /scans/body/:id/save: keep the result, optionally linked to progress photos. */
export const saveBodyScanRequestSchema = z.object({
  photoIds: z
    .array(z.string().regex(/^[a-f0-9]{24}$/i, 'Not a photo id.'))
    .max(BODY_SCAN_LIMITS.photosMax)
    .default([]),
});
export type SaveBodyScanRequest = z.infer<typeof saveBodyScanRequestSchema>;

export const bodyScanListQuerySchema = z.object({
  cursor: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .optional(),
});

/** One area across two scans: what each said, if anything. */
export interface AreaComparison {
  area: BodyArea;
  previous: string | null;
  current: string | null;
}

export interface BodyScanComparison {
  daysBetween: number;
  /** Poses in both scans: comparisons between different poses are unreliable. */
  sharedPoses: PhotoPose[];
  bodyFat: {
    previous: BodyScan['bodyFatEstimate'];
    current: BodyScan['bodyFatEstimate'];
    /** True when the ranges overlap: any difference is within the estimate's uncertainty. */
    overlapping: boolean;
  } | null;
  areas: AreaComparison[];
}

const daysApart = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * A side-by-side of two saved scans. It only lines up what each scan said; it does not judge
 * progress, because two photo sessions differ in light, pose and clothing.
 */
export function compareBodyScans(previous: BodyScan, current: BodyScan): BodyScanComparison {
  const areas = BODY_AREAS.flatMap((area) => {
    const before = previous.observations.find((o) => o.area === area)?.note ?? null;
    const now = current.observations.find((o) => o.area === area)?.note ?? null;
    return before || now ? [{ area, previous: before, current: now }] : [];
  });
  const p = previous.bodyFatEstimate;
  const c = current.bodyFatEstimate;
  return {
    daysBetween: daysApart(previous.localDate, current.localDate),
    sharedPoses: current.poses.filter((pose) => previous.poses.includes(pose)),
    bodyFat:
      p || c
        ? {
            previous: p,
            current: c,
            overlapping: Boolean(p && c && p.lowPct <= c.highPct && c.lowPct <= p.highPct),
          }
        : null,
    areas,
  };
}

/** "18–24%": the only way a body-fat estimate is ever written. */
export function bodyFatRangeLabel(estimate: { lowPct: number; highPct: number }): string {
  return `${estimate.lowPct}–${estimate.highPct}%`;
}
