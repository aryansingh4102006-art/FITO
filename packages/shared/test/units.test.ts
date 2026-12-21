import { describe, expect, it } from 'vitest';
import { cmToIn, displayMass, inToCm, kgToLb, lbToKg, roundTo } from '../src';

describe('unit conversion', () => {
  it('converts mass both ways', () => {
    expect(kgToLb(100)).toBeCloseTo(220.462, 3);
    expect(lbToKg(kgToLb(82.5))).toBeCloseTo(82.5, 10);
  });

  it('converts length both ways', () => {
    expect(cmToIn(2.54)).toBeCloseTo(1, 10);
    expect(inToCm(70)).toBeCloseTo(177.8, 10);
  });

  it('rounds without floating-point artefacts', () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(82.449, 1)).toBe(82.4);
  });

  it('formats stored kilograms for the selected unit system', () => {
    expect(displayMass(82.46, 'metric')).toEqual({ value: 82.5, unit: 'kg' });
    expect(displayMass(82.46, 'imperial')).toEqual({ value: 181.8, unit: 'lb' });
  });
});
