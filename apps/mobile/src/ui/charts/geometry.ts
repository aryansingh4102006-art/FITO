/**
 * Pure chart geometry, kept apart from rendering so it can be tested: value scales with
 * readable gridlines, a monotone curve (it never overshoots the data, so a weight line never
 * dips below a real minimum), and nearest-point lookup for touch scrubbing.
 */

export interface Point {
  x: number;
  y: number;
}

/** A step of 1, 2, 2.5 or 5 × 10ⁿ that splits `span` into about `count` intervals. */
export function niceStep(span: number, count = 4): number {
  if (!(span > 0)) return 1;
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const residual = raw / magnitude;
  const factor =
    residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10;
  return factor * magnitude;
}

/**
 * The value range to draw and its gridlines: rounded outwards to the step, padded so a flat
 * line sits in the middle rather than on an edge. `zero` keeps 0 in range (bars, totals).
 */
export function valueDomain(
  values: readonly number[],
  { zero = false, include = [] as readonly number[], ticks = 4 } = {},
): { min: number; max: number; ticks: number[] } {
  const all = [...values, ...include].filter(Number.isFinite);
  if (all.length === 0) return { min: 0, max: 1, ticks: [0, 1] };
  let lo = Math.min(...all, ...(zero ? [0] : []));
  let hi = Math.max(...all);
  if (hi === lo) {
    const pad = Math.abs(hi) * 0.05 || 1;
    hi += pad;
    if (!zero || lo !== 0) lo -= pad;
  }
  const step = niceStep(hi - lo, ticks);
  const min = zero && lo >= 0 ? 0 : Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const out: number[] = [];
  for (let v = min; v <= max + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return { min, max, ticks: out };
}

export const scale = (value: number, d0: number, d1: number, r0: number, r1: number) =>
  d1 === d0 ? (r0 + r1) / 2 : r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);

/**
 * SVG path through the points with monotone cubic interpolation (Fritsch–Carlson): smooth, but
 * between two points the curve never goes above or below both of them.
 */
export function monotonePath(points: readonly Point[]): string {
  const n = points.length;
  const first = points[0];
  if (!first) return '';
  if (n === 1) return `M${first.x},${first.y}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    dx.push(b.x - a.x || 1e-6);
    slope.push((b.y - a.y) / (b.x - a.x || 1e-6));
  }
  const tangent: number[] = [slope[0] ?? 0];
  for (let i = 1; i < n - 1; i++) {
    const s0 = slope[i - 1] ?? 0;
    const s1 = slope[i] ?? 0;
    if (s0 * s1 <= 0) tangent.push(0);
    else {
      const w0 = 2 * (dx[i] ?? 0) + (dx[i - 1] ?? 0);
      const w1 = (dx[i] ?? 0) + 2 * (dx[i - 1] ?? 0);
      tangent.push((w0 + w1) / (w0 / s0 + w1 / s1));
    }
  }
  tangent.push(slope[n - 2] ?? 0);

  const f = (v: number) => Math.round(v * 100) / 100;
  let d = `M${f(first.x)},${f(first.y)}`;
  for (let i = 0; i < n - 1; i++) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    const h = (dx[i] ?? 0) / 3;
    d += `C${f(a.x + h)},${f(a.y + (tangent[i] ?? 0) * h)} ${f(b.x - h)},${f(b.y - (tangent[i + 1] ?? 0) * h)} ${f(b.x)},${f(b.y)}`;
  }
  return d;
}

/** The area under a line path down to `baseline`, for a gradient fill. */
export function areaPath(points: readonly Point[], baseline: number): string {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return '';
  return `${monotonePath(points)}L${last.x},${baseline}L${first.x},${baseline}Z`;
}

/** Straight-line length through the points: a lower bound for the curve's length. */
export function polylineLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/** Index of the point nearest to `x` horizontally (points sorted by x), or -1 when empty. */
export function nearestIndex(points: readonly Point[], x: number): number {
  if (points.length === 0) return -1;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((points[mid] as Point).x < x) lo = mid;
    else hi = mid;
  }
  const dLo = Math.abs((points[lo] as Point).x - x);
  const dHi = Math.abs((points[hi] as Point).x - x);
  return dHi < dLo ? hi : lo;
}
