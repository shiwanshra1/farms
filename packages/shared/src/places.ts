import { z } from 'zod';

/**
 * UX 1.1 §6 and §18: pan-India places from the Local Government Directory (LGD). Ids are LGD codes
 * (strings of digits). KV holds one file per state; the Worker serves slices of it.
 */

export const lgdCode = z.string().regex(/^\d{1,8}$/);
export type LgdCode = z.infer<typeof lgdCode>;

const name = z.object({ en: z.string().min(1), hi: z.string().optional() });

export const placeState = z.object({
  lgd: lgdCode,
  name,
  /** Name in the state's own script when it is not Hindi. */
  local: z.string().optional(),
  /** Our short id (ISO 3166-2:IN suffix, e.g. UP) when we have one. */
  code: z.string().max(8).optional(),
});
export type PlaceState = z.infer<typeof placeState>;

export const placeDistrict = z.object({
  lgd: lgdCode,
  stateLgd: lgdCode,
  name,
  local: z.string().optional(),
  agroRegionId: z.string().optional(),
  hasMandi: z.boolean().optional(),
});
export type PlaceDistrict = z.infer<typeof placeDistrict>;

/** [lgd, districtLgd, nameEn, nameLocal] */
export const placeSubDistrict = z.tuple([lgdCode, lgdCode, z.string(), z.string()]);
export type PlaceSubDistrict = z.infer<typeof placeSubDistrict>;

/** Compact village row: [villageLgd, nameEn, nameLocal, subDistrictLgd, pin | null]. */
export const placeVillage = z.tuple([lgdCode, z.string(), z.string(), lgdCode, z.string().regex(/^\d{6}$/).nullable()]);
export type PlaceVillage = z.infer<typeof placeVillage>;

/** KV `places:v1:state:<stateLgd>` (UX 1.1 §18). */
export const placesStateFile = z.object({
  version: z.string(),
  state: placeState,
  districts: z.array(placeDistrict),
  subDistricts: z.array(placeSubDistrict),
  /** Villages grouped by district LGD code. */
  villages: z.record(lgdCode, z.array(placeVillage)),
});
export type PlacesStateFile = z.infer<typeof placesStateFile>;

/** What the app saves on the farmer after a place search. */
export const chosenPlace = z.object({
  stateLgd: lgdCode,
  districtLgd: lgdCode,
  subDistrictLgd: lgdCode.optional(),
  villageLgd: lgdCode.optional(),
  villageName: z.string().min(1).max(120),
  pin: z.string().regex(/^\d{6}$/).optional(),
});
export type ChosenPlace = z.infer<typeof chosenPlace>;

/**
 * Folds spelling differences so "Baliya", "BALLIA" and "Balliaa" compare equal-ish:
 * lower case, no accents or nukta, no punctuation, doubled letters collapsed, aa→a, ee→i, oo→u, w→v.
 */
export function normalisePlaceName(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]|\u093c/g, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ')
    .replace(/w/g, 'v')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Levenshtein distance, stopping early once it passes `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * How well `query` matches a place name: 0 = exact, 1 = prefix, 2 = contains, 3 = within 2 edits,
 * null = no match. Both sides are normalised; names in a local script match exactly or by prefix.
 */
export function placeMatchRank(query: string, ...names: string[]): number | null {
  const q = normalisePlaceName(query);
  if (!q) return null;
  let best: number | null = null;
  for (const raw of names) {
    const n = normalisePlaceName(raw);
    if (!n) continue;
    let r: number | null = null;
    if (n === q) r = 0;
    else if (n.startsWith(q)) r = 1;
    else if (n.includes(q)) r = 2;
    else if (/^[a-z0-9 ]+$/.test(q) && q.length >= 4 && editDistance(q, n.slice(0, q.length + 2), 2) <= 2) r = 3;
    if (r !== null && (best === null || r < best)) best = r;
  }
  return best;
}
