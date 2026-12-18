import AsyncStorage from '@react-native-async-storage/async-storage';
import type { z } from 'zod';
import {
  placesDistrictsRes,
  placesLocateRes,
  placesNearestRes,
  placesPinRes,
  placesStatesRes,
  placesSubDistrictsRes,
  placesVillagesRes,
  type PlaceDistrict,
  type PlaceState,
  type PlaceSubDistrict,
  type PlaceVillage,
  type PlacesLocateQuery,
  type PlacesLocateRes,
} from '@anvaddya/shared';
import { normalisePlaceName } from '@anvaddya/shared';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
const PREFIX = 'anvaddya.places.';
const VILLAGE_LRU_KEY = `${PREFIX}vil-lru`;
/** District village lists kept on the phone (AsyncStorage is small on Android: ~6 MB in all). */
export const VILLAGE_FILES_KEPT = 8;

/** Thrown when the network fails and this file was never downloaded. */
export class PlacesOfflineError extends Error {}
/** Thrown when the code is unknown (404). */
export class PlacesNotFoundError extends Error {}

const memory = new Map<string, unknown>();

/**
 * D2 `/v1/places/*` (public, no auth). Each answer is kept on the phone with its ETag: the next
 * call sends If-None-Match (304 = no download) and, offline, the kept copy is used.
 * Cost: 0 Firestore reads; 1 Worker request per screen open at most.
 */
async function getPlaces<S extends z.ZodType>(
  path: string,
  schema: S,
  opts: { village?: string } = {},
): Promise<z.output<S>> {
  if (memory.has(path)) return memory.get(path) as z.output<S>;
  const key = PREFIX + path;
  const kept = await AsyncStorage.getItem(key).catch(() => null);
  const keptDoc = kept ? (JSON.parse(kept) as { etag?: string; body: unknown }) : null;
  let body: unknown;
  try {
    const res = await fetch(`${API}/v1/places${path}`, {
      headers: keptDoc?.etag ? { 'if-none-match': keptDoc.etag } : {},
    });
    if (res.status === 304 && keptDoc) {
      body = keptDoc.body;
      if (opts.village) await rememberVillageFile(opts.village);
    } else if (res.status === 404) throw new PlacesNotFoundError(path);
    else if (!res.ok) throw new Error(`places ${res.status}`);
    else {
      body = await res.json();
      const etag = res.headers.get('etag') ?? undefined;
      await AsyncStorage.setItem(key, JSON.stringify({ etag, body })).catch(() => undefined);
      if (opts.village) await rememberVillageFile(opts.village);
    }
  } catch (e) {
    if (e instanceof PlacesNotFoundError) throw e;
    if (!keptDoc) throw new PlacesOfflineError(path);
    body = keptDoc.body;
  }
  const parsed = schema.parse(body);
  memory.set(path, parsed);
  return parsed;
}

/** Keeps the last `VILLAGE_FILES_KEPT` district village files; older ones are removed. */
async function rememberVillageFile(districtLgd: string): Promise<void> {
  const raw = await AsyncStorage.getItem(VILLAGE_LRU_KEY).catch(() => null);
  const list = ((raw ? JSON.parse(raw) : []) as string[]).filter((d) => d !== districtLgd);
  list.unshift(districtLgd);
  const drop = list.splice(VILLAGE_FILES_KEPT);
  await AsyncStorage.setItem(VILLAGE_LRU_KEY, JSON.stringify(list)).catch(() => undefined);
  for (const d of drop)
    await AsyncStorage.removeItem(`${PREFIX}/villages?district=${d}`).catch(() => undefined);
}

/** For tests: forget the in-memory copies. */
export function clearPlacesMemory(): void {
  memory.clear();
}

export async function loadStates(): Promise<PlaceState[]> {
  return (await getPlaces('/states', placesStatesRes)).states;
}

export async function loadDistricts(stateLgd: string): Promise<PlaceDistrict[]> {
  return (await getPlaces(`/districts?state=${stateLgd}`, placesDistrictsRes)).districts;
}

export async function loadSubDistricts(districtLgd: string): Promise<PlaceSubDistrict[]> {
  return (await getPlaces(`/subdistricts?district=${districtLgd}`, placesSubDistrictsRes))
    .subDistricts;
}

export async function loadVillages(districtLgd: string): Promise<PlaceVillage[]> {
  return (
    await getPlaces(`/villages?district=${districtLgd}`, placesVillagesRes, {
      village: districtLgd,
    })
  ).villages;
}

export interface PinResult {
  state: PlaceState;
  district: PlaceDistrict;
  villages: PlaceVillage[];
}

/** A 6-digit PIN → its district and the villages with that PIN; null when no village has it. */
export async function lookupPin(pin: string): Promise<PinResult | null> {
  if (!/^\d{6}$/.test(pin)) return null;
  let r;
  try {
    r = await getPlaces(`/pin/${pin}`, placesPinRes);
  } catch (e) {
    if (e instanceof PlacesNotFoundError) return null;
    throw e;
  }
  const state = (await loadStates()).find((s) => s.lgd === r.stateLgd);
  const district = (await loadDistricts(r.stateLgd)).find((d) => d.lgd === r.districtLgd);
  return state && district ? { state, district, villages: r.villages } : null;
}

/** The LGD state and district for one of our content districts (by state id and English name). */
export async function placeForContentDistrict(
  contentName: string,
  stateCode: string,
): Promise<{ state: PlaceState; district: PlaceDistrict } | null> {
  const state = (await loadStates()).find((s) => s.code === stateCode);
  if (!state) return null;
  const district = (await loadDistricts(state.lgd)).find(
    (d) => normalisePlaceName(d.name.en) === normalisePlaceName(contentName),
  );
  return district ? { state, district } : null;
}

/**
 * D3 "Use my location": GPS → district + the nearest villages (OSM coordinates on the Worker).
 * The point is rounded to 3 decimals (~100 m) before it leaves the phone and is never kept: no
 * AsyncStorage, no memory cache. Village rows come from the (cached) district file.
 */
export async function nearestPlace(
  lat: number,
  lng: number,
): Promise<{ state: PlaceState; district: PlaceDistrict; villages: PlaceVillage[] } | null> {
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const res = await fetch(`${API}/v1/places/nearest?lat=${r3(lat)}&lng=${r3(lng)}`);
  if (res.status === 404 || res.status === 503) return null;
  if (!res.ok) throw new Error(`places ${res.status}`);
  const r = placesNearestRes.parse(await res.json());
  const state = (await loadStates()).find((s) => s.lgd === r.stateLgd);
  const district = (await loadDistricts(r.stateLgd)).find((d) => d.lgd === r.districtLgd);
  if (!state || !district) return null;
  const all = await loadVillages(district.lgd).catch(() => [] as PlaceVillage[]);
  const byLgd = new Map(all.map((v) => [v[0], v]));
  const villages = r.villages.map((v) => byLgd.get(v.lgd)).filter((v): v is PlaceVillage => !!v);
  return { state, district, villages };
}

/**
 * A21: where the map flies for a picked place (D8 `/v1/places/locate`). Each answer is kept on
 * the phone like the other place files, so a place seen once flies offline too. Null when the
 * Worker has no position for it. Cost: 1 Worker request (304 when kept), 0 Firestore reads.
 */
export async function locatePlace(q: PlacesLocateQuery): Promise<PlacesLocateRes | null> {
  const qs = (['kind', 'lgd', 'district', 'sub', 'state'] as const)
    .flatMap((k) => (q[k] ? [`${k}=${q[k]}`] : []))
    .join('&');
  try {
    return await getPlaces(`/locate?${qs}`, placesLocateRes);
  } catch (e) {
    if (e instanceof PlacesNotFoundError) return null;
    throw e;
  }
}
