import regionsFile from '@anvaddya/content/data/pilotRegions.json';
import { pilotRegions, pilotStatusOf, type PilotRegion, type PilotStatus } from '@anvaddya/shared';

/**
 * Pilot districts (decision D14), built into the app from content. District data (mandi prices,
 * history, later ML) loads only for `live` and `next` districts; elsewhere screens say the area is
 * coming soon. 0 reads.
 */
export const PILOT_REGIONS: readonly PilotRegion[] = pilotRegions.parse(regionsFile);

/** Accepts an LGD district code or a content district id (e.g. `up-ballia`). */
export function pilotStatus(district: string | null | undefined, regions: readonly PilotRegion[] = PILOT_REGIONS): PilotStatus | undefined {
  if (!district) return undefined;
  const lgd = regions.find((r) => r.districtId === district)?.districtLgd ?? district;
  return pilotStatusOf(regions, lgd);
}

/** True when the district's data jobs run (live or next). */
export const hasDistrictData = (district: string | null | undefined, regions: readonly PilotRegion[] = PILOT_REGIONS) => {
  const s = pilotStatus(district, regions);
  return s === 'live' || s === 'next';
};
