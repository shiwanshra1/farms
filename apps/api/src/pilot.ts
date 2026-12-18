import regionsFile from '@anvaddya/content/data/pilotRegions.json';
import { dataDistricts, pilotRegions, type PilotRegion } from '@anvaddya/shared';

/**
 * Pilot districts (decision D14) from content `pilotRegions.json`, built into the Worker. Data jobs
 * (mandi import, live top-up, history, ML features) run only for districts whose status is `live`
 * or `next`. Changing a wave's status needs a content change and a Worker deploy.
 */
export const PILOT_REGIONS: readonly PilotRegion[] = pilotRegions.parse(regionsFile);
export const PILOT_DATA_DISTRICTS: ReadonlySet<string> = new Set(dataDistricts(PILOT_REGIONS));
export const isPilotDataDistrict = (districtLgd: string | null | undefined, set: ReadonlySet<string> = PILOT_DATA_DISTRICTS) =>
  !!districtLgd && set.has(districtLgd);
