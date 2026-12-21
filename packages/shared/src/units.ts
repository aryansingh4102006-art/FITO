/**
 * Unit conversion. FITO stores metric (kg, cm) everywhere and converts only for display.
 */

export const KG_PER_LB = 0.45359237;
export const CM_PER_INCH = 2.54;

export type UnitSystem = 'metric' | 'imperial';

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

export function cmToIn(cm: number): number {
  return cm / CM_PER_INCH;
}

export function inToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

/** Rounds to a fixed number of decimals without floating-point artefacts like 82.49999. */
export function roundTo(value: number, decimals = 0): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Converts a stored kilogram value to the user's display unit. */
export function displayMass(
  kg: number,
  system: UnitSystem,
  decimals = 1,
): { value: number; unit: 'kg' | 'lb' } {
  return system === 'metric'
    ? { value: roundTo(kg, decimals), unit: 'kg' }
    : { value: roundTo(kgToLb(kg), decimals), unit: 'lb' };
}

export const INCHES_PER_FOOT = 12;

/** Splits a height into whole feet and inches (inches rounded to `decimals`), e.g. 180 cm → 5 ft 10.9 in. */
export function cmToFeetInches(cm: number, decimals = 0): { feet: number; inches: number } {
  const totalInches = roundTo(cmToIn(cm), decimals);
  let feet = Math.floor(totalInches / INCHES_PER_FOOT);
  let inches = roundTo(totalInches - feet * INCHES_PER_FOOT, decimals);
  if (inches >= INCHES_PER_FOOT) {
    feet += 1;
    inches = 0;
  }
  return { feet, inches };
}

export function feetInchesToCm(feet: number, inches: number): number {
  return inToCm(feet * INCHES_PER_FOOT + inches);
}

/** A stored centimetre value in the user's display unit, e.g. "180 cm" or "5′11″". */
export function formatHeight(cm: number, system: UnitSystem): string {
  if (system === 'metric') return `${roundTo(cm)} cm`;
  const { feet, inches } = cmToFeetInches(cm);
  return `${feet}′${inches}″`;
}
