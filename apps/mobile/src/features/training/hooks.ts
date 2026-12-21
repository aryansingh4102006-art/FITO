import { useEffect, useState } from 'react';
import { useMe } from '@/lib/account/me';
import type { WeightUnit } from '@/lib/training/workout';

/** The signed-in user's weight unit: lb for imperial accounts, otherwise kg. */
export function useWeightUnit(): WeightUnit {
  const me = useMe();
  return me.status === 'ready' && me.me.preferences.units === 'imperial' ? 'lb' : 'kg';
}

/** The current time, re-rendering every `intervalMs` while `active`. */
export function useNow(active = true, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs]);
  return now;
}

/** 3725 → "1:02:05"; 125 → "2:05". */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** 3725 → "1 h 2 min"; 1500 → "25 min". */
export function formatDuration(totalSec: number): string {
  const minutes = Math.max(1, Math.round(totalSec / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

/** "Mon 21 Dec" for a YYYY-MM-DD date. */
export function formatDay(localDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}
