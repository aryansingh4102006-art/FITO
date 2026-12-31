import { resolveApiBaseUrl } from '@/lib/config';
import {
  addDays,
  formatLongDate,
  formatShortLocalDate,
  greetingFor,
  toLocalDate,
  weekOf,
  weekdayInitial,
} from '@/lib/dates';
import { formatInteger, formatSigned } from '@/lib/format';

describe('resolveApiBaseUrl', () => {
  it('prefers the public env value and strips trailing slashes', () => {
    expect(resolveApiBaseUrl('https://api.fito.app/', false, 'android')).toBe(
      'https://api.fito.app',
    );
  });

  it('uses the emulator host alias in Android development', () => {
    expect(resolveApiBaseUrl(undefined, true, 'android')).toBe('http://10.0.2.2:3000');
    expect(resolveApiBaseUrl('', true, 'ios')).toBe('http://localhost:3000');
  });

  it('has no fallback in release builds', () => {
    expect(resolveApiBaseUrl(undefined, false, 'android')).toBeNull();
  });

  it('accepts only https in release builds', () => {
    expect(resolveApiBaseUrl('http://api.fito.app', false, 'android')).toBeNull();
    expect(resolveApiBaseUrl('http://127.0.0.1:3000', false, 'android')).toBeNull();
    expect(resolveApiBaseUrl('ftp://api.fito.app', false, 'android')).toBeNull();
    expect(resolveApiBaseUrl('HTTPS://api.fito.app/', false, 'android')).toBe(
      'HTTPS://api.fito.app',
    );
  });

  it('still allows a local http address in development', () => {
    expect(resolveApiBaseUrl('http://127.0.0.1:3000/', true, 'android')).toBe(
      'http://127.0.0.1:3000',
    );
  });
});

describe('dates', () => {
  const sat = new Date(2026, 11, 19, 20, 30); // Saturday 19 Dec 2026, 20:30 local

  it('formats local dates', () => {
    expect(toLocalDate(sat)).toBe('2026-12-19');
    expect(formatLongDate(sat)).toBe('Saturday, 19 Dec');
    expect(formatShortLocalDate('2026-01-05')).toBe('5 Jan');
  });

  it('builds a Monday-first week', () => {
    const week = weekOf(sat).map(toLocalDate);
    expect(week).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(weekOf(sat).map(weekdayInitial).join('')).toBe('MTWTFSS');
  });

  it('handles Sunday and month/year boundaries', () => {
    const sunday = new Date(2027, 0, 3);
    expect(toLocalDate(weekOf(sunday)[0]!)).toBe('2026-12-28');
    expect(toLocalDate(addDays(new Date(2026, 11, 31), 1))).toBe('2027-01-01');
  });

  it('greets by time of day', () => {
    expect(greetingFor(new Date(2026, 0, 1, 7))).toBe('Good morning');
    expect(greetingFor(new Date(2026, 0, 1, 13))).toBe('Good afternoon');
    expect(greetingFor(new Date(2026, 0, 1, 21))).toBe('Good evening');
    expect(greetingFor(new Date(2026, 0, 1, 2))).toBe('Good evening');
  });
});

describe('format', () => {
  it('groups thousands deterministically', () => {
    expect(formatInteger(18420)).toBe('18,420');
    expect(formatInteger(999.6)).toBe('1,000');
    expect(formatInteger(-1234)).toBe('-1,234');
  });

  it('signs deltas and avoids "-0.0"', () => {
    expect(formatSigned(1.26)).toBe('+1.3');
    expect(formatSigned(-0.84)).toBe('−0.8');
    expect(formatSigned(-0.01)).toBe('0.0');
  });
});
