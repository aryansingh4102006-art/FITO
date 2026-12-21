/**
 * Display units and formatting for Progress. The API stores metric; imperial accounts see
 * pounds and inches. Dates are the user's local calendar days (YYYY-MM-DD).
 */
import { CM_PER_INCH, KG_PER_LB } from '@fito/shared';
import { useMe } from '@/lib/account/me';
import { formatInteger } from '@/lib/format';

export interface BodyUnits {
  mass: 'kg' | 'lb';
  length: 'cm' | 'in';
}

export const METRIC: BodyUnits = { mass: 'kg', length: 'cm' };
export const IMPERIAL: BodyUnits = { mass: 'lb', length: 'in' };

export function useBodyUnits(): BodyUnits {
  const me = useMe();
  return me.status === 'ready' && me.me.preferences.units === 'imperial' ? IMPERIAL : METRIC;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const trim = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export const massFromKg = (kg: number, units: BodyUnits) =>
  round1(units.mass === 'lb' ? kg / KG_PER_LB : kg);
export const massToKg = (value: number, units: BodyUnits) =>
  Math.round((units.mass === 'lb' ? value * KG_PER_LB : value) * 100) / 100;
export const lengthFromCm = (cm: number, units: BodyUnits) =>
  round1(units.length === 'in' ? cm / CM_PER_INCH : cm);
export const lengthToCm = (value: number, units: BodyUnits) =>
  round1(units.length === 'in' ? value * CM_PER_INCH : value);

/** "82.4 kg" */
export const formatMass = (kg: number, units: BodyUnits) =>
  `${trim(massFromKg(kg, units))} ${units.mass}`;
/** "+1.2 kg" / "−0.8 kg" / "0 kg" */
export function formatMassDelta(kg: number, units: BodyUnits): string {
  const v = massFromKg(Math.abs(kg), units);
  if (v === 0) return `0 ${units.mass}`;
  return `${kg > 0 ? '+' : '−'}${trim(v)} ${units.mass}`;
}
export const formatLength = (cm: number, units: BodyUnits) =>
  `${trim(lengthFromCm(cm, units))} ${units.length}`;
export function formatLengthDelta(cm: number, units: BodyUnits): string {
  const v = lengthFromCm(Math.abs(cm), units);
  if (v === 0) return `0 ${units.length}`;
  return `${cm > 0 ? '+' : '−'}${trim(v)} ${units.length}`;
}

/** Training volume: "12,400 kg" / "27,337 lb". */
export const formatVolume = (kg: number, units: BodyUnits) =>
  `${formatInteger(units.mass === 'lb' ? kg / KG_PER_LB : kg)} ${units.mass}`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (localDate: string) => localDate.split('-').map(Number) as [number, number, number];

/** "7 Dec" */
export function dayLabel(localDate: string): string {
  const [, m, d] = parts(localDate);
  return `${d} ${MONTHS[m - 1] ?? ''}`;
}
/** "7 Dec 2025" */
export function fullDayLabel(localDate: string): string {
  const [y, m, d] = parts(localDate);
  return `${d} ${MONTHS[m - 1] ?? ''} ${y}`;
}
/** "Dec" */
export function monthLabel(localDate: string): string {
  return MONTHS[parts(localDate)[1] - 1] ?? '';
}
/** "December 2026" */
export function monthTitle(localDate: string): string {
  const long = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const [y, m] = parts(localDate);
  return `${long[m - 1] ?? ''} ${y}`;
}

/** "1 h 5 min" from seconds; "45 min". */
export function hoursLabel(totalSec: number): string {
  const minutes = Math.round(totalSec / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
