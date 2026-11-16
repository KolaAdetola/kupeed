/**
 * Time helpers for Today. People now arrive in paced batches built on demand (get_my_feed), so there is no fixed drop
 * time: the database says when the next batch unlocks. Lagos has no daylight saving.
 */
export const CAMPUS_TIMEZONE = 'Africa/Lagos';

export type PartOfDay = 'morning' | 'afternoon' | 'night';

/** Seconds since local midnight in the campus timezone. */
function secondsIntoDay(now: Date, timeZone: string): { h: number; secs: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const h = get('hour');
  return { h, secs: h * 3600 + get('minute') * 60 + get('second') };
}

/** Morning 05:00 to 11:59, afternoon 12:00 to 17:59, night 18:00 to 04:59. */
export function partOfDay(now: Date, timeZone = CAMPUS_TIMEZONE): PartOfDay {
  const { h } = secondsIntoDay(now, timeZone);
  return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : 'night';
}

/** Milliseconds until an ISO time (never below 0). The next batch's unlock time comes from the database. */
export function msUntil(iso: string, now: Date): number {
  return Math.max(0, new Date(iso).getTime() - now.getTime());
}

/** 5h 12m, or 12m 30s in the last hour. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`;
}
