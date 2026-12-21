/** Calendar helpers that must agree between the app and the API. */

/** The calendar date (YYYY-MM-DD) at `at` in an IANA time zone, e.g. the user's "today". */
export function localDateIn(timeZone: string, at: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** The calendar year at `at` in an IANA time zone. */
export function localYearIn(timeZone: string, at: Date): number {
  return Number(localDateIn(timeZone, at).slice(0, 4));
}

/** A YYYY-MM-DD date moved by whole days (calendar arithmetic, no time zone involved). */
export function addLocalDays(localDate: string, days: number): string {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The Monday of the (Monday-first) week containing a YYYY-MM-DD date. */
export function mondayOf(localDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addLocalDays(localDate, -((weekday + 6) % 7));
}
