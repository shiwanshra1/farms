/**
 * UX 1.1 §7.4: Agmarknet's state and district names → LGD codes. Agmarknet spells districts its own
 * way ("Kanpur(Dehat)", "Sant Kabir Nagar", old names), so names are normalised and matched within
 * the same state by Jaro-Winkler similarity (≥ 0.9); manual `overrides` win. Pure functions.
 */

/** Lower case, accents and punctuation removed, brackets kept as words ("Kanpur(Dehat)" → "kanpur dehat"). */
export function normaliseDistrict(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(district|dist|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Jaro-Winkler similarity in [0, 1]. */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array<boolean>(a.length).fill(false);
  const bm = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (bm[j] || a[i] !== b[j]) continue;
      am[i] = bm[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;
  let t = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!am[i]) continue;
    while (!bm[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

export const MATCH_MIN = 0.9;

export interface LgdName {
  lgd: string;
  name: string;
}
export interface LgdDistrictName extends LgdName {
  stateLgd: string;
}

/** Agmarknet's "State|District" key. */
export const pairKey = (state: string, district: string) => `${state.trim()}|${district.trim()}`;

function best<T extends LgdName>(name: string, list: T[]): { item: T; score: number } | null {
  const n = normaliseDistrict(name);
  let top: { item: T; score: number } | null = null;
  for (const item of list) {
    const m = normaliseDistrict(item.name);
    // Exact after normalising, or one name is the other plus a word ("Ballia" / "Ballia Nagar").
    const score = m === n ? 1 : jaroWinkler(n, m);
    if (!top || score > top.score) top = { item, score };
  }
  return top;
}

export interface DistrictMatch {
  /** "State|District" → [stateLgd, districtLgd]. */
  map: Record<string, [string, string]>;
  unmatched: string[];
}

/**
 * Matches Agmarknet (state, district) pairs to LGD. `overrides` ("State|District" → districtLgd)
 * win; a state that does not match leaves its districts unmatched.
 */
export function matchDistricts(
  pairs: [string, string][],
  states: LgdName[],
  districts: LgdDistrictName[],
  overrides: Record<string, string> = {},
): DistrictMatch {
  const map: Record<string, [string, string]> = {};
  const unmatched: string[] = [];
  const stateOf = new Map<string, string | null>();
  for (const [state, district] of pairs) {
    const key = pairKey(state, district);
    if (map[key] || unmatched.includes(key)) continue;
    const forced = overrides[key];
    if (forced) {
      const d = districts.find((x) => x.lgd === forced);
      if (d) {
        map[key] = [d.stateLgd, d.lgd];
        continue;
      }
    }
    if (!stateOf.has(state)) {
      const s = best(state, states);
      stateOf.set(state, s && s.score >= MATCH_MIN ? s.item.lgd : null);
    }
    const stateLgd = stateOf.get(state);
    const d = stateLgd ? best(district, districts.filter((x) => x.stateLgd === stateLgd)) : null;
    if (stateLgd && d && d.score >= MATCH_MIN) map[key] = [stateLgd, d.item.lgd];
    else unmatched.push(key);
  }
  return { map, unmatched: unmatched.sort() };
}
