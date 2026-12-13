import { normalisePlaceName, placeDistrict, placeState, placeSubDistrict, placeVillage, type District, type PlaceDistrict, type PlaceState, type PlaceSubDistrict, type PlaceVillage } from '@anvaddya/shared';
import {
  PLACES_DISTRICTS_KEY,
  PLACES_META_KEY,
  PLACES_PINS_KEY,
  PLACES_STATES_KEY,
  placesPartKey,
  placesStateKey,
  type PlacesMeta,
  type PlacesStateHeader,
} from './store';

/** Rows as they come from the LGD parquet files (only the columns we use). */
export interface LgdRows {
  states: { state_code: string; state_name: string; state_name_local?: string | null }[];
  districts: { district_code: string; district_name: string; state_code: string }[];
  subdistricts: { subdistrict_code: string; subdistrict_name: string; district_code: string }[];
  villages: {
    village_code: string;
    village_name: string;
    village_name_local?: string | null;
    village_status?: string | null;
    district_code: string;
    subdistrict_code: string;
  }[];
  pins: { village_code: string; pincode: string }[];
}

/** Our short state id and Hindi name, by normalised LGD English name. Not agronomy: public names. */
const STATE_INFO: Record<string, [string, string]> = {
  'andaman and nicobar islands': ['AN', 'अंडमान और निकोबार द्वीपसमूह'],
  'andhra pradesh': ['AP', 'आंध्र प्रदेश'],
  'arunachal pradesh': ['AR', 'अरुणाचल प्रदेश'],
  assam: ['AS', 'असम'],
  bihar: ['BR', 'बिहार'],
  chandigarh: ['CH', 'चंडीगढ़'],
  chhattisgarh: ['CG', 'छत्तीसगढ़'],
  'dadra and nagar haveli and daman and diu': ['DH', 'दादरा और नगर हवेली और दमन और दीव'],
  delhi: ['DL', 'दिल्ली'],
  goa: ['GA', 'गोवा'],
  gujarat: ['GJ', 'गुजरात'],
  haryana: ['HR', 'हरियाणा'],
  'himachal pradesh': ['HP', 'हिमाचल प्रदेश'],
  'jammu and kashmir': ['JK', 'जम्मू और कश्मीर'],
  jharkhand: ['JH', 'झारखंड'],
  karnataka: ['KA', 'कर्नाटक'],
  kerala: ['KL', 'केरल'],
  ladakh: ['LA', 'लद्दाख'],
  lakshadweep: ['LD', 'लक्षद्वीप'],
  'madhya pradesh': ['MP', 'मध्य प्रदेश'],
  maharashtra: ['MH', 'महाराष्ट्र'],
  manipur: ['MN', 'मणिपुर'],
  meghalaya: ['ML', 'मेघालय'],
  mizoram: ['MZ', 'मिज़ोरम'],
  nagaland: ['NL', 'नागालैंड'],
  odisha: ['OD', 'ओडिशा'],
  puducherry: ['PY', 'पुदुच्चेरी'],
  punjab: ['PB', 'पंजाब'],
  rajasthan: ['RJ', 'राजस्थान'],
  sikkim: ['SK', 'सिक्किम'],
  'tamil nadu': ['TN', 'तमिलनाडु'],
  telangana: ['TG', 'तेलंगाना'],
  tripura: ['TR', 'त्रिपुरा'],
  'uttar pradesh': ['UP', 'उत्तर प्रदेश'],
  uttarakhand: ['UK', 'उत्तराखंड'],
  'west bengal': ['WB', 'पश्चिम बंगाल'],
};

const stateKeyOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Our short state id (UP, HR…) for an LGD state name, if we have one. */
export const stateIdOf = (lgdName: string): string | undefined => STATE_INFO[stateKeyOf(lgdName)]?.[0];

/** A part holds whole districts and stops growing past this size (bytes, UTF-8): decoding ~1 MB costs ~5 ms of the free plan's 10 ms CPU. */
export const PART_BYTES = 1_000_000;
/** KV free tier: 25 MiB per value. */
export const KV_VALUE_MAX = 25 * 1024 * 1024;

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const utf8 = (s: string) => new TextEncoder().encode(s).length;
const byCode = (a: string, b: string) => Number(a) - Number(b);

export interface BuiltPlaces {
  meta: PlacesMeta;
  /** KV key → value (strings), in upload order: parts and headers first, meta last. */
  entries: [string, string][];
  warnings: string[];
}

/**
 * Builds every KV value from the LGD rows. Only inhabited villages are kept. Districts we have
 * agronomy for get their Hindi name and agro region from the content (matched by LGD code, else by
 * English name in the same state). Everything is checked with the shared Zod schemas.
 */
/** A content district; `lgdCode` is in the content file (PLACEHOLDER until the founder fills it). */
export type ContentDistrict = District & { lgdCode?: string };

export function buildPlaces(rows: LgdRows, version: string, content: ContentDistrict[], builtAt: string): BuiltPlaces {
  const warnings: string[] = [];

  const states: PlaceState[] = rows.states
    .map((s) => {
      const en = clean(s.state_name);
      const info = STATE_INFO[stateKeyOf(en)];
      if (!info) warnings.push(`state ${s.state_code} "${en}" has no short id or Hindi name`);
      const local = clean(s.state_name_local);
      const st: PlaceState = { lgd: String(s.state_code), name: { en, ...(info ? { hi: info[1] } : {}) }, ...(info ? { code: info[0] } : {}) };
      // LGD often repeats the English name in capitals as the "local" name; keep only a real script.
      if (local && /[^ -~]/.test(local) && local !== info?.[1]) st.local = local;
      return placeState.parse(st);
    })
    .sort((a, b) => byCode(a.lgd, b.lgd));
  const stateCode = new Map(states.map((s) => [s.lgd, s.code]));

  const matched = new Set<string>();
  const contentFor = (stateLgd: string, nameEn: string, lgd: string) => {
    const code = stateCode.get(stateLgd);
    const c =
      content.find((x) => x.lgdCode === lgd) ??
      content.find((x) => x.stateId === code && normalisePlaceName(x.name.en) === normalisePlaceName(nameEn));
    if (c) matched.add(c.id);
    return c;
  };

  const districts: PlaceDistrict[] = rows.districts
    .map((d) => {
      const lgd = String(d.district_code);
      const en = clean(d.district_name);
      const c = contentFor(String(d.state_code), en, lgd);
      return placeDistrict.parse({
        lgd,
        stateLgd: String(d.state_code),
        name: { en, ...(c?.name.hi ? { hi: c.name.hi } : {}) },
        ...(c ? { agroRegionId: c.agroRegionId } : {}),
      });
    })
    .sort((a, b) => byCode(a.lgd, b.lgd));
  const districtState = new Map(districts.map((d) => [d.lgd, d.stateLgd]));
  for (const c of content) if (!matched.has(c.id)) warnings.push(`content district ${c.id} matched no LGD district`);

  const subs = new Map<string, PlaceSubDistrict[]>();
  for (const s of rows.subdistricts) {
    const dl = String(s.district_code);
    const st = districtState.get(dl);
    if (!st) continue;
    const row = placeSubDistrict.parse([String(s.subdistrict_code), dl, clean(s.subdistrict_name), '']);
    (subs.get(st) ?? subs.set(st, []).get(st)!).push(row);
  }

  // First (lowest) PIN per village, for a stable result.
  const pinOf = new Map<string, string>();
  for (const p of rows.pins) {
    const pin = clean(p.pincode);
    if (!/^\d{6}$/.test(pin)) continue;
    const v = String(p.village_code);
    const had = pinOf.get(v);
    if (!had || pin < had) pinOf.set(v, pin);
  }

  const villagesByDistrict = new Map<string, PlaceVillage[]>();
  let villageCount = 0;
  let skipped = 0;
  for (const v of rows.villages) {
    if (v.village_status && v.village_status !== 'Inhabitant') continue;
    const dl = String(v.district_code);
    const en = clean(v.village_name);
    if (!districtState.has(dl) || !en) {
      skipped++;
      continue;
    }
    const row: PlaceVillage = [String(v.village_code), en, clean(v.village_name_local), String(v.subdistrict_code), pinOf.get(String(v.village_code)) ?? null];
    const ok = placeVillage.safeParse(row);
    if (!ok.success) {
      skipped++;
      continue;
    }
    (villagesByDistrict.get(dl) ?? villagesByDistrict.set(dl, []).get(dl)!).push(row);
    villageCount++;
  }
  if (skipped) warnings.push(`${skipped} villages skipped (no name, unknown district or bad code)`);
  for (const list of villagesByDistrict.values()) list.sort((a, b) => a[1].localeCompare(b[1]));

  // PIN → the district holding most of its villages (ties: lowest district code).
  const pinDistricts = new Map<string, Map<string, number>>();
  for (const [dl, list] of villagesByDistrict) {
    for (const v of list) {
      if (!v[4]) continue;
      const m = pinDistricts.get(v[4]) ?? pinDistricts.set(v[4], new Map()).get(v[4])!;
      m.set(dl, (m.get(dl) ?? 0) + 1);
    }
  }
  const pinLines = [...pinDistricts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pin, m]) => {
      const [dl] = [...m.entries()].sort((a, b) => b[1] - a[1] || byCode(a[0], b[0]))[0]!;
      return `${pin},${districtState.get(dl)},${dl}`;
    });

  const entries: [string, string][] = [];
  for (const st of states) {
    const ds = districts.filter((d) => d.stateLgd === st.lgd);
    const parts: Record<string, number> = {};
    const partTexts: string[] = [];
    let cur = '';
    for (const d of ds) {
      const list = villagesByDistrict.get(d.lgd);
      if (!list?.length) continue;
      const line = `${d.lgd}\t${JSON.stringify(list)}`;
      if (cur && utf8(cur) + utf8(line) + 1 > PART_BYTES) {
        partTexts.push(cur);
        cur = '';
      }
      cur = cur ? `${cur}\n${line}` : line;
      parts[d.lgd] = partTexts.length;
    }
    if (cur) partTexts.push(cur);
    partTexts.forEach((t, i) => entries.push([placesPartKey(st.lgd, i), t]));
    const header: PlacesStateHeader = {
      version,
      state: st,
      districts: ds,
      subDistricts: (subs.get(st.lgd) ?? []).sort((a, b) => byCode(a[0], b[0])),
      parts,
      partCount: partTexts.length,
    };
    entries.push([placesStateKey(st.lgd), JSON.stringify(header)]);
  }

  const meta: PlacesMeta = {
    version,
    builtAt,
    counts: {
      states: states.length,
      districts: districts.length,
      subDistricts: [...subs.values()].reduce((n, l) => n + l.length, 0),
      villages: villageCount,
      pins: pinLines.length,
    },
  };
  entries.push([PLACES_DISTRICTS_KEY, JSON.stringify(districts)]);
  entries.push([PLACES_STATES_KEY, JSON.stringify(states)]);
  entries.push([PLACES_PINS_KEY, pinLines.join('\n')]);
  // Meta last: the version (and so every ETag) changes only once all data is in place.
  entries.push([PLACES_META_KEY, JSON.stringify(meta)]);

  for (const [k, v] of entries) if (utf8(v) > KV_VALUE_MAX) throw new Error(`${k} is ${utf8(v)} bytes, over the KV limit`);
  return { meta, entries, warnings };
}
