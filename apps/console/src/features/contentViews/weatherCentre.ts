import type { CallEvent } from '../callList/callList';

export type CentreEvent = CallEvent & { zoneIds?: string[]; cells: string[] };

/** Add days to a YYYY-MM-DD date (UTC math, no time zone drift). */
export const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Events that overlap the next `days` days, soonest first; zone managers see only their zones. Pure. */
export function upcoming(events: CentreEvent[], today: string, days: number, zones: string[] | 'all'): CentreEvent[] {
  const end = plusDays(today, days);
  return events
    .filter((e) => e.to >= today && e.from <= end)
    .filter((e) => zones === 'all' || (e.zoneIds ?? []).some((z) => zones.includes(z)))
    .sort((a, b) => a.from.localeCompare(b.from) || b.severity - a.severity);
}
