/**
 * Turns a validated model answer into what FITO is willing to show. The model is asked to be
 * careful; this is where it is enforced:
 * - no analysis at all when no usable photo shows one adult;
 * - body fat only as a range at least 5 points wide, only with usable photos and enough
 *   confidence, never a single figure;
 * - posture judged from a front or back photo alone is capped at medium confidence;
 * - text trimmed and length-limited, duplicates dropped, at most one observation per area.
 */
import {
  BODY_SCAN_DISCLAIMER_VERSION,
  BODY_SCAN_LIMITS,
  type PhotoPose,
  type PhotoQualityIssue,
} from '@fito/shared';
import type { ModelBodyScan } from '@/server/ai/prompts/body-scan';
import type { BodyScanDoc } from '@/server/db/collections';

type Result = NonNullable<BodyScanDoc['result']>;

/** Below this the model is guessing: no body-fat range is shown. */
export const BODY_FAT_MIN_CONFIDENCE = 0.35;
/** Posture from a front or back photo alone is uncertain. */
const POSTURE_WITHOUT_SIDE_MAX = 0.6;
/** Any photo problem caps the overall confidence. */
const WITH_ISSUES_MAX = 0.6;

const clean = (value: string | null | undefined): string | null => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > BODY_SCAN_LIMITS.textMax
    ? `${text.slice(0, BODY_SCAN_LIMITS.textMax - 1).trimEnd()}…`
    : text;
};

function cleanList(values: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const text = clean(value);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push(text);
    if (out.length === max) break;
  }
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A range of whole percentages, at least the minimum width, inside plausible bounds. */
export function bodyFatRange(
  low: number,
  high: number,
): { lowPct: number; highPct: number } | null {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
  const { bodyFatMin: min, bodyFatMax: max, bodyFatMinWidth: width } = BODY_SCAN_LIMITS;
  let lo = Math.floor(Math.min(low, high));
  let hi = Math.ceil(Math.max(low, high));
  if (hi < min || lo > max) return null;
  lo = Math.max(min, lo);
  hi = Math.min(max, hi);
  // Widen around the middle until the range is wide enough, staying inside the bounds.
  while (hi - lo < width) {
    if (lo > min) lo -= 1;
    if (hi - lo < width && hi < max) hi += 1;
  }
  return { lowPct: lo, highPct: hi };
}

export function sanitiseBodyScan(answer: ModelBodyScan, poses: PhotoPose[]): Result {
  const issues: Result['qualityIssues'] = [];
  const usablePoses = new Set<PhotoPose>();
  for (const photo of answer.photos) {
    if (!poses.includes(photo.pose)) continue; // a pose we never sent
    for (const issue of new Set(photo.issues)) issues.push({ pose: photo.pose, issue });
    if (photo.usable) usablePoses.add(photo.pose);
  }
  // A photo the model didn't report on is treated as unreadable rather than assumed fine.
  if (!answer.personDetected && !issues.some((i) => i.issue === 'no_person'))
    issues.push({ pose: null, issue: 'no_person' as PhotoQualityIssue });

  const limitations = cleanList(answer.limitations, BODY_SCAN_LIMITS.limitationsMax);
  const base = {
    qualityIssues: issues,
    disclaimerVersion: BODY_SCAN_DISCLAIMER_VERSION,
  };
  const analysable = answer.personDetected && !answer.appearsMinor && usablePoses.size > 0;

  if (!analysable) {
    return {
      ...base,
      analysable: false,
      summary: null,
      observations: [],
      posture: { assessable: false, notes: [] },
      trackingSuggestions: [],
      bodyFatEstimate: null,
      overallConfidence: null,
      limitations: answer.appearsMinor
        ? ['The body scanner is for adults only, so these photos were not analysed.']
        : limitations,
    };
  }

  const seenAreas = new Set<string>();
  const observations: Result['observations'] = [];
  for (const o of answer.observations) {
    const note = clean(o.note);
    if (!note || seenAreas.has(o.area)) continue;
    seenAreas.add(o.area);
    observations.push({ area: o.area, note, confidence: round2(o.confidence) });
    if (observations.length === BODY_SCAN_LIMITS.observationsMax) break;
  }

  const postureCap = usablePoses.has('side') ? 1 : POSTURE_WITHOUT_SIDE_MAX;
  const postureNotes = answer.posture.assessable
    ? answer.posture.notes
        .map((n) => ({
          note: clean(n.note),
          confidence: round2(Math.min(n.confidence, postureCap)),
        }))
        .filter((n): n is { note: string; confidence: number } => n.note !== null)
        .slice(0, BODY_SCAN_LIMITS.postureNotesMax)
    : [];

  const fat = answer.bodyFat;
  const range =
    fat.estimable &&
    fat.confidence >= BODY_FAT_MIN_CONFIDENCE &&
    fat.lowPct !== null &&
    fat.highPct !== null
      ? bodyFatRange(fat.lowPct, fat.highPct)
      : null;

  const hasIssues = issues.length > 0 || usablePoses.size < poses.length;
  const overall = round2(Math.min(answer.overallConfidence, hasIssues ? WITH_ISSUES_MAX : 1));

  const extra: string[] = [];
  if (poses.length === 1)
    extra.push('Only one pose was analysed. Front, side and back photos give a fuller picture.');
  if (usablePoses.size < poses.length)
    extra.push('Some photos could not be read well and were left out of these observations.');

  return {
    ...base,
    analysable: true,
    summary: clean(answer.summary),
    observations,
    posture: { assessable: postureNotes.length > 0, notes: postureNotes },
    trackingSuggestions: cleanList(answer.trackingSuggestions, BODY_SCAN_LIMITS.suggestionsMax),
    bodyFatEstimate: range ? { ...range, confidence: round2(fat.confidence) } : null,
    overallConfidence: overall,
    limitations: cleanList([...limitations, ...extra], BODY_SCAN_LIMITS.limitationsMax),
  };
}
