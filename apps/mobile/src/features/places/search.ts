import { normalisePlaceName, placeMatchRank, type District, type PlaceDistrict, type PlaceVillage } from '@anvaddya/shared';
import { hasDevanagari, toLatin } from './translit';

export interface VillageHit {
  village: PlaceVillage;
  rank: number;
}

/** Most results a search returns (the list is for tapping, not browsing). */
export const MAX_HITS = 30;

/** Rank of one place for a query: English and local names, plus a transliterated Hindi query. */
export function rankPlace(query: string, en: string, local: string): number | null {
  const direct = placeMatchRank(query, en, local);
  if (!hasDevanagari(query)) return direct;
  const latin = placeMatchRank(toLatin(query), en);
  if (direct === null) return latin;
  if (latin === null) return direct;
  return Math.min(direct, latin);
}

/** Two reusable rows for `within2` (the search is synchronous, so sharing them is safe). */
let rowA: number[] = new Array<number>(64).fill(0);
let rowB: number[] = new Array<number>(64).fill(0);

const counts = new Array<number>(128).fill(0);

/**
 * Cheap lower bound: letters that differ in count between `a` and `b` (ASCII only). Each edit
 * fixes at most one missing and one extra letter, so a bound above 2 rules the pair out.
 */
function letterGap(a: string, b: string): number {
  for (let i = 0; i < a.length; i++) counts[a.charCodeAt(i) & 127]!++;
  for (let i = 0; i < b.length; i++) counts[b.charCodeAt(i) & 127]!--;
  let extra = 0;
  let missing = 0;
  for (let i = 0; i < a.length; i++) {
    const c = a.charCodeAt(i) & 127;
    if (counts[c]! > 0) extra += counts[c]!;
    counts[c] = 0;
  }
  for (let i = 0; i < b.length; i++) {
    const c = b.charCodeAt(i) & 127;
    if (counts[c]! < 0) missing -= counts[c]!;
    counts[c] = 0;
  }
  return Math.max(extra, missing);
}

/** True when `a` and `b` are at most 2 edits apart (Levenshtein with an early stop). */
export function within2(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 2) return false;
  if (letterGap(a, b) > 2) return false;
  if (b.length + 1 > rowA.length) {
    rowA = new Array<number>(b.length + 1).fill(0);
    rowB = new Array<number>(b.length + 1).fill(0);
  }
  let prev = rowA;
  let cur = rowB;
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let best = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const sub = prev[j - 1]! + (ca === b.charCodeAt(j - 1) ? 0 : 1);
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, sub);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > 2) return false;
    const t = prev;
    prev = cur;
    cur = t;
  }
  return prev[b.length]! <= 2;
}

/** Same ranking as `placeMatchRank`, on names normalised in advance. */
function rankNormalised(q: string, latinQuery: boolean, names: readonly string[]): number | null {
  let best: number | null = null;
  for (let k = 0; k < names.length; k++) {
    const n = names[k]!;
    if (!n) continue;
    let r: number | null = null;
    if (n === q) r = 0;
    else if (n.startsWith(q)) r = 1;
    else if (n.includes(q)) r = 2;
    // Spelling mistakes: English name only (index 0), same first letter, up to 2 edits.
    else if (k === 0 && latinQuery && q.length >= 4 && n[0] === q[0] && within2(q, n.slice(0, q.length + 2))) r = 3;
    if (r !== null && (best === null || r < best)) best = r;
    if (best === 0) break;
  }
  return best;
}

/** Normalised [english, local] names per village list, built once per list (a district file). */
const index = new WeakMap<readonly PlaceVillage[], [string, string][]>();
function namesOf(villages: readonly PlaceVillage[]): [string, string][] {
  let n = index.get(villages);
  if (!n) {
    n = villages.map((v) => [normalisePlaceName(v[1]), normalisePlaceName(v[2])]);
    index.set(villages, n);
  }
  return n;
}

/**
 * U6 on-device village search over one district (or a few): exact, then prefix, contains, then
 * up to 2 edits; ties keep the shorter name first. Names are normalised once per district list,
 * so a query over ~3,000 villages takes a few ms.
 */
export function searchVillages(villages: readonly PlaceVillage[], query: string, max = MAX_HITS): VillageHit[] {
  const q = normalisePlaceName(query);
  if (!q) return [];
  const latinQ = /^[a-z0-9 ]+$/.test(q);
  const hindi = hasDevanagari(query) ? normalisePlaceName(toLatin(query)) : '';
  const names = namesOf(villages);
  const hits: VillageHit[] = [];
  for (let i = 0; i < villages.length; i++) {
    const [en, local] = names[i]!;
    let r = rankNormalised(q, latinQ, [en, local]);
    if (hindi) {
      const h = rankNormalised(hindi, true, [en]);
      if (h !== null && (r === null || h < r)) r = h;
    }
    if (r !== null) hits.push({ village: villages[i]!, rank: r });
  }
  return hits.sort((a, b) => a.rank - b.rank || a.village[1].length - b.village[1].length || a.village[1].localeCompare(b.village[1])).slice(0, max);
}

export function searchDistricts(districts: readonly PlaceDistrict[], query: string): PlaceDistrict[] {
  if (!query.trim()) return [...districts];
  return districts
    .flatMap((d) => {
      const r = rankPlace(query, d.name.en, d.name.hi ?? d.local ?? '');
      return r === null ? [] : [{ d, r }];
    })
    .sort((a, b) => a.r - b.r || a.d.name.en.localeCompare(b.d.name.en))
    .map((x) => x.d);
}

/** Villages with this PIN code. */
export const villagesWithPin = (villages: readonly PlaceVillage[], pin: string) => villages.filter((v) => v[4] === pin);

/**
 * Migration fallback (UX 1.1 §6.6): the content district (old id like `up-ballia`) for an LGD
 * district, so agronomy, weather and mandi keep working. Matches the content `lgdCode` once the
 * founder fills it, else the English name within the same state.
 */
export function contentDistrictFor(d: PlaceDistrict, stateCode: string | undefined, content: readonly District[]): District | undefined {
  const byCode = content.find((c) => (c as District & { lgdCode?: string }).lgdCode === d.lgd);
  if (byCode) return byCode;
  const n = normalisePlaceName(d.name.en);
  return content.find((c) => c.stateId === stateCode && normalisePlaceName(c.name.en) === n);
}
