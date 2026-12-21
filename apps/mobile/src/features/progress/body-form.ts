/**
 * The body log form: text fields in the user's units, converted to metric and checked with the
 * same shared schema the server uses, so the app shows the server's own rules before sending.
 */
import {
  BODY_SITES,
  logMeasurementRequestSchema,
  replaceMeasurementRequestSchema,
  type BodyMeasurement,
  type BodySite,
  type LogMeasurementRequest,
  type ReplaceMeasurementRequest,
} from '@fito/shared';
import { parseNumber } from '@/lib/training/workout';
import { lengthFromCm, lengthToCm, massFromKg, massToKg, type BodyUnits } from './format';

export interface BodyForm {
  weight: string;
  bodyFat: string;
  sites: Record<BodySite, string>;
}

export const EMPTY_FORM: BodyForm = {
  weight: '',
  bodyFat: '',
  sites: { chest: '', waist: '', hips: '', arms: '', thighs: '', calves: '' },
};

export type FormErrors = Partial<Record<'weight' | 'bodyFat' | BodySite | 'form', string>>;

/** Pre-fills the form from a stored entry (editing). */
export function formFromEntry(entry: BodyMeasurement, units: BodyUnits): BodyForm {
  const text = (v: number | null, convert: (n: number) => number) =>
    v === null ? '' : String(convert(v));
  return {
    weight: text(entry.weightKg, (n) => massFromKg(n, units)),
    bodyFat: text(entry.bodyFatPct, (n) => n),
    sites: Object.fromEntries(
      BODY_SITES.map((s) => [s, text(entry.circumferencesCm[s], (n) => lengthFromCm(n, units))]),
    ) as Record<BodySite, string>,
  };
}

type Values = ReplaceMeasurementRequest;

/** Converts the fields; non-numbers become field errors. */
function readValues(form: BodyForm, units: BodyUnits): { values: Values; errors: FormErrors } {
  const errors: FormErrors = {};
  const values: Values = {};
  const num = (text: string, field: keyof FormErrors) => {
    if (text.trim() === '') return undefined;
    const n = parseNumber(text);
    if (n === null) errors[field] = 'Enter a number.';
    return n ?? undefined;
  };
  const w = num(form.weight, 'weight');
  if (w !== undefined) values.weightKg = massToKg(w, units);
  const bf = num(form.bodyFat, 'bodyFat');
  if (bf !== undefined) values.bodyFatPct = bf;
  for (const site of BODY_SITES) {
    const v = num(form.sites[site], site);
    if (v !== undefined) (values.circumferencesCm ??= {})[site] = lengthToCm(v, units);
  }
  return { values, errors };
}

/** Maps a schema issue path to the form field it belongs to. */
function fieldOf(path: readonly PropertyKey[]): keyof FormErrors {
  const [first, second] = path;
  if (first === 'weightKg') return 'weight';
  if (first === 'bodyFatPct') return 'bodyFat';
  if (first === 'circumferencesCm' && typeof second === 'string') return second as BodySite;
  return 'form';
}

/** Range messages are written in kg/cm by the schema; restate them in the user's units. */
function unitMessage(field: keyof FormErrors, message: string, units: BodyUnits): string {
  if (field === 'weight' && units.mass === 'lb') return 'Enter a weight between 66 and 661 lb.';
  if (field !== 'weight' && field !== 'bodyFat' && field !== 'form' && units.length === 'in')
    return 'Enter a measurement between 4 and 98 in.';
  return message;
}

export type FormResult<T> = { ok: true; request: T } | { ok: false; errors: FormErrors };

function check<T>(
  schema: {
    safeParse: (
      v: unknown,
    ) =>
      | { success: true; data: T }
      | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
  },
  input: unknown,
  units: BodyUnits,
  errors: FormErrors,
): FormResult<T> {
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, request: parsed.data };
  const out: FormErrors = {};
  for (const issue of parsed.error.issues) {
    const field = fieldOf(issue.path);
    out[field] ??= unitMessage(field, issue.message, units);
  }
  return { ok: false, errors: out };
}

export function buildLogRequest(
  form: BodyForm,
  localDate: string,
  units: BodyUnits,
): FormResult<LogMeasurementRequest> {
  const { values, errors } = readValues(form, units);
  return check(logMeasurementRequestSchema, { ...values, localDate }, units, errors);
}

export function buildReplaceRequest(
  form: BodyForm,
  units: BodyUnits,
): FormResult<ReplaceMeasurementRequest> {
  const { values, errors } = readValues(form, units);
  return check(replaceMeasurementRequestSchema, values, units, errors);
}
