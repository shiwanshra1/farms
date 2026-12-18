import { z } from 'zod';
import { languageCode } from './languages';
import { stateId } from './geo';

/**
 * Pilot regions (decision D14, 18 Dec 2026): the districts where Anvaddya runs, in waves. One list
 * (content `pilotRegions.json`) decides which districts the data jobs load (mandi prices, history,
 * ML features) so the free D1 write limit holds. Anyone can still sign up; outside a live district
 * the app says "coming soon in your area" where district data is needed.
 */

export const PILOT_STATUSES = ['live', 'next', 'planned'] as const;
export const pilotStatus = z.enum(PILOT_STATUSES);
export type PilotStatus = z.infer<typeof pilotStatus>;

export const pilotRegion = z.object({
  /** LGD district code. */
  districtLgd: z.string().regex(/^\d{1,6}$/),
  /** Content district id when the bundle has one (e.g. `up-ballia`). */
  districtId: z.string().min(1).optional(),
  name: z.string().min(1).max(80),
  stateId,
  stateLgd: z.string().regex(/^\d{1,3}$/),
  wave: z.number().int().min(1).max(9),
  /** Languages farmers here use, first = default. */
  languages: z.array(languageCode).min(1).max(3),
  status: pilotStatus,
});
export type PilotRegion = z.infer<typeof pilotRegion>;

export const pilotRegions = z
  .array(pilotRegion)
  .max(200)
  .refine((r) => new Set(r.map((x) => x.districtLgd)).size === r.length, 'Each district once');

/** Daily cap on rows written to D1 by our own jobs; the free plan stops writes at 100,000. */
export const D1_DAILY_WRITE_BUDGET = 60_000;

/** Status of a district in the pilot; `undefined` = not a pilot district. */
export function pilotStatusOf(regions: readonly PilotRegion[], districtLgd: string | undefined): PilotStatus | undefined {
  if (!districtLgd) return undefined;
  return regions.find((r) => r.districtLgd === districtLgd)?.status;
}

/** Districts whose data jobs run: live and next (next = loading data before going live). */
export function dataDistricts(regions: readonly PilotRegion[]): string[] {
  return regions.filter((r) => r.status !== 'planned').map((r) => r.districtLgd);
}
