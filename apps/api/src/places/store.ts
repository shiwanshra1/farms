import type { DistrictPolygons, PolygonIndex } from './geo';
import type { PlaceDistrict, PlaceState, PlaceSubDistrict, PlaceVillage } from '@anvaddya/shared';

/**
 * UX 1.1 §6.2 / §18 places in Workers KV, written by `scripts/places-build.ts`:
 * - `places:v1:meta`      `{ version, counts, builtAt }`
 * - `places:v1:states`    `PlaceState[]`
 * - `places:v1:districts` `PlaceDistrict[]` (all India, for district → state)
 * - `places:v1:pins`      text, one line per PIN: `<pin>,<stateLgd>,<districtLgd>`
 * - `places:v1:state:<stateLgd>` header: districts, sub-districts and which part holds each district
 * - `places:v1:vil:<stateLgd>:<part>` text, one line per district: `<districtLgd>\t<PlaceVillage[] JSON>`
 * A state is split into parts of about 1 MB so a request reads and decodes only one part, not the
 * whole state (UP alone is ~7 MB), which keeps the Worker inside the free plan's CPU time.
 */
export const PLACES_META_KEY = 'places:v1:meta';
export const PLACES_STATES_KEY = 'places:v1:states';
export const PLACES_DISTRICTS_KEY = 'places:v1:districts';
export const PLACES_PINS_KEY = 'places:v1:pins';
export const placesStateKey = (stateLgd: string) => `places:v1:state:${stateLgd}`;
export const placesPartKey = (stateLgd: string, part: number) => `places:v1:vil:${stateLgd}:${part}`;
/** D3 (OSM, ODbL): district outlines per state, their index, and village coordinates per district. */
export const PLACES_POLY_INDEX_KEY = 'places:v1:distpoly:index';
export const placesPolyKey = (stateLgd: string) => `places:v1:distpoly:${stateLgd}`;
export const placesGeoKey = (districtLgd: string) => `places:v1:geo:${districtLgd}`;

export interface PlacesMeta {
  version: string;
  builtAt: string;
  counts: { states: number; districts: number; subDistricts: number; villages: number; pins: number };
}

export interface PlacesStateHeader {
  version: string;
  state: PlaceState;
  districts: PlaceDistrict[];
  subDistricts: PlaceSubDistrict[];
  /** District LGD → part number. */
  parts: Record<string, number>;
  partCount: number;
}

/** The villages of one district from a part's text, or null when the district is not in it. */
export function sliceDistrict(partText: string, districtLgd: string): PlaceVillage[] | null {
  const tag = `${districtLgd}\t`;
  let start = partText.startsWith(tag) ? 0 : partText.indexOf(`\n${tag}`);
  if (start < 0) return null;
  if (start > 0) start += 1;
  const end = partText.indexOf('\n', start);
  return JSON.parse(partText.slice(start + tag.length, end < 0 ? undefined : end)) as PlaceVillage[];
}

/** `[stateLgd, districtLgd]` for a PIN from the pins text, or null. */
export function findPin(pinsText: string, pin: string): [string, string] | null {
  const tag = `${pin},`;
  let start = pinsText.startsWith(tag) ? 0 : pinsText.indexOf(`\n${tag}`);
  if (start < 0) return null;
  if (start > 0) start += 1;
  const end = pinsText.indexOf('\n', start);
  const [, s, d] = pinsText.slice(start, end < 0 ? undefined : end).split(',');
  return s && d ? [s, d] : null;
}

/**
 * Per-isolate memory cache of KV values (1 hour), so repeat requests cost no KV read and no
 * re-parse. Holds at most `MAX_ENTRIES` values; the oldest goes first.
 */
const TTL_MS = 3_600_000;
const MAX_ENTRIES = 24;
const memo = new Map<string, { at: number; value: unknown }>();

async function cached<T>(kv: KVNamespace, key: string, kind: 'json' | 'text', now: number): Promise<T | null> {
  const hit = memo.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value as T;
  const value = kind === 'json' ? await kv.get<T>(key, 'json') : ((await kv.get(key, 'text')) as T | null);
  if (value === null) return null;
  memo.delete(key);
  memo.set(key, { at: now, value });
  while (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  return value;
}

/** For tests: forget everything cached in this isolate. */
export function clearPlacesMemo(): void {
  memo.clear();
}

export class PlacesStore {
  constructor(
    private readonly kv: KVNamespace,
    private readonly now: () => number = Date.now,
  ) {}

  meta() {
    return cached<PlacesMeta>(this.kv, PLACES_META_KEY, 'json', this.now());
  }
  states() {
    return cached<PlaceState[]>(this.kv, PLACES_STATES_KEY, 'json', this.now());
  }
  allDistricts() {
    return cached<PlaceDistrict[]>(this.kv, PLACES_DISTRICTS_KEY, 'json', this.now());
  }
  stateHeader(stateLgd: string) {
    return cached<PlacesStateHeader>(this.kv, placesStateKey(stateLgd), 'json', this.now());
  }

  async district(districtLgd: string): Promise<PlaceDistrict | null> {
    return (await this.allDistricts())?.find((d) => d.lgd === districtLgd) ?? null;
  }

  async villages(stateLgd: string, districtLgd: string): Promise<PlaceVillage[] | null> {
    const header = await this.stateHeader(stateLgd);
    const part = header?.parts[districtLgd];
    if (part === undefined) return null;
    const text = await cached<string>(this.kv, placesPartKey(stateLgd, part), 'text', this.now());
    return text === null ? null : sliceDistrict(text, districtLgd);
  }

  polyIndex() {
    return cached<PolygonIndex>(this.kv, PLACES_POLY_INDEX_KEY, 'json', this.now());
  }
  polygons(stateLgd: string) {
    return cached<DistrictPolygons>(this.kv, placesPolyKey(stateLgd), 'json', this.now());
  }
  geo(districtLgd: string) {
    return cached<string>(this.kv, placesGeoKey(districtLgd), 'text', this.now());
  }

  async pin(pin: string): Promise<[string, string] | null> {
    const text = await cached<string>(this.kv, PLACES_PINS_KEY, 'text', this.now());
    return text === null ? null : findPin(text, pin);
  }
}
