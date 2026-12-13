import mapFile from '../../data/agmark-district-map.json';
import { pairKey } from './districtMatch';

/**
 * The committed Agmarknet → LGD district map (`apps/api/data/agmark-district-map.json`, public names
 * only), written by `pnpm --filter @anvaddya/api mandi:district-map`.
 */
export interface AgmarkDistrictMap {
  version: string;
  /** "State|District" → [stateLgd, districtLgd]. */
  map: Record<string, [string, string]>;
  /** Manual fixes: "State|District" → districtLgd. */
  overrides: Record<string, string>;
  /** Our content district id → LGD district code (for the launch districts' agronomy). */
  content: Record<string, string>;
  unmatched: string[];
}

// JSON imports type tuples as string[]; the file is written by the script with this shape.
export const AGMARK_DISTRICTS = mapFile as unknown as AgmarkDistrictMap;

/** [stateLgd, districtLgd] for an Agmarknet state and district, or null. */
export function lgdForAgmark(state: string, district: string, m: AgmarkDistrictMap = AGMARK_DISTRICTS): [string, string] | null {
  return m.map[pairKey(state, district)] ?? null;
}

/** Content district id for an LGD district code, if it is one of ours. */
export function contentIdForLgd(districtLgd: string, m: AgmarkDistrictMap = AGMARK_DISTRICTS): string | null {
  for (const [id, lgd] of Object.entries(m.content)) if (lgd === districtLgd) return id;
  return null;
}
