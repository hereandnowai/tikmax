import { parseIsoDate } from '@/i18n';

/**
 * Calendar-day helpers for the back office, where dates are typed and ranged
 * rather than picked from the traveller's fourteen-day strip.
 *
 * Everything is a 'YYYY-MM-DD' local calendar day, never a UTC instant: a
 * report "for the 23rd" means the 23rd where the reader is.
 */

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now);
}

export function addDays(isoDate: string, days: number): string {
  const d = parseIsoDate(isoDate);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** True for a real calendar day written as YYYY-MM-DD — not 2026-02-30. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toIsoDate(parseIsoDate(value)) === value;
}
