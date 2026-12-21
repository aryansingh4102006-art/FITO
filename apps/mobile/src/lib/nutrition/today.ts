import { localDateIn } from '@fito/shared';

/** The user's calendar day: in their saved time zone, or the device's before onboarding. */
export function diaryToday(timeZone: string | null | undefined, now: Date = new Date()): string {
  const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return localDateIn(zone, now);
}
