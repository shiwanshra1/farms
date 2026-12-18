/**
 * D3 GPS → village (UX 1.1 §6.5 A): pure geometry over two KV formats built from OpenStreetMap
 * (ODbL) by `scripts/places-osm.ts`. Coordinates come in, are rounded, and are never logged.
 */

export type BBox = [minLng: number, minLat: number, maxLng: number, maxLat: number];

/** `places:v1:distpoly:<stateLgd>`: simplified district outlines, rings as flat [lng,lat,…]. */
export interface DistrictPolygons {
  stateLgd: string;
  bbox: BBox;
  districts: { lgd: string; bbox: BBox; rings: number[][] }[];
}

/** `places:v1:distpoly:index`: which state outline file may hold a point. */
export type PolygonIndex = { stateLgd: string; bbox: BBox }[];

/** India's rough box: anything outside is not a farm we serve. */
export const INDIA_BBOX: BBox = [68, 6, 97.5, 37.5];

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

export const inBox = (b: BBox, lng: number, lat: number) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3];

/** Even-odd test over every ring (outer rings and holes alike). */
export function inRings(rings: number[][], lng: number, lat: number): boolean {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i]!, yi = r[i + 1]!, xj = r[j]!, yj = r[j + 1]!;
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export function districtAt(polys: DistrictPolygons, lng: number, lat: number): string | null {
  for (const d of polys.districts) if (inBox(d.bbox, lng, lat) && inRings(d.rings, lng, lat)) return d.lgd;
  return null;
}

/** Great-circle distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** `places:v1:geo:<districtLgd>`: one line per matched village, `lgd,lat,lng` (3 decimals). */
export function geoLines(rows: [lgd: string, lat: number, lng: number][]): string {
  return rows.map(([l, a, b]) => `${l},${round3(a)},${round3(b)}`).join('\n');
}

export function nearestVillages(text: string, lat: number, lng: number, k = 5): { lgd: string; distanceKm: number }[] {
  const out: { lgd: string; distanceKm: number }[] = [];
  for (const line of text.split('\n')) {
    // D8 lines (`d,…` district, `s<lgd>,…` sub-district) are not villages.
    if (line.startsWith('d,') || /^s\d/.test(line)) continue;
    const [l, a, b] = line.split(',');
    const vlat = Number(a);
    const vlng = Number(b);
    if (!l || !Number.isFinite(vlat) || !Number.isFinite(vlng)) continue;
    out.push({ lgd: l, distanceKm: Math.round(haversineKm(lat, lng, vlat, vlng) * 10) / 10 });
  }
  return out.sort((x, y) => x.distanceKm - y.distanceKm || x.lgd.localeCompare(y.lgd)).slice(0, k);
}

// ---------------------------------------------------------------- D8: locate a place

/**
 * D8 (PHASE_2_SPEC §5): extra lines in `places:v1:geo:<districtLgd>` so any place of the district
 * is found with that one KV value:
 *   `d,<lat>,<lng>,<minLng>,<minLat>,<maxLng>,<maxLat>`  district centre (outline box centre) + box
 *   `s<subLgd>,<lat>,<lng>`                              sub-district: mean of its matched villages
 *                                                         (none matched → no line; locate falls back)
 */
export function locLines(bbox: BBox | undefined, subOf: Map<string, string>, coords: Map<string, [number, number]>, subLgds: string[]): string {
  const lines: string[] = [];
  const centre: [number, number] | undefined = bbox ? [(bbox[1] + bbox[3]) / 2, (bbox[0] + bbox[2]) / 2] : undefined;
  if (bbox && centre) lines.push(['d', round3(centre[0]), round3(centre[1]), ...bbox.map(round3)].join(','));
  const sums = new Map<string, [number, number, number]>();
  for (const [v, [la, ln]] of coords) {
    const s = subOf.get(v);
    if (!s) continue;
    const x = sums.get(s) ?? [0, 0, 0];
    sums.set(s, [x[0] + la, x[1] + ln, x[2] + 1]);
  }
  for (const s of [...new Set(subLgds)].sort()) {
    const x = sums.get(s);
    if (x) lines.push(`s${s},${round3(x[0] / x[2])},${round3(x[1] / x[2])}`);
  }
  return lines.join('\n');
}

export type LocateKind = 'village' | 'subdistrict' | 'district' | 'state';
export interface Located {
  lat: number;
  lng: number;
  bbox?: BBox;
  /** True when the point is a stand-in (sub-district or district centre), not the place itself. */
  approx: boolean;
  zoom: number;
}
// PHASE_2_SPEC §5: village 15, district 11 (a district or state with a box fits the box instead).
export const LOCATE_ZOOM: Record<LocateKind, number> = { village: 15, subdistrict: 12, district: 11, state: 7 };

const lineOf = (text: string, tag: string) => {
  const at = text.startsWith(tag) ? 0 : text.indexOf(`\n${tag}`);
  if (at < 0) return null;
  const start = at === 0 ? 0 : at + 1;
  const end = text.indexOf('\n', start);
  return text.slice(start, end < 0 ? undefined : end).split(',');
};
const num = (v: string | undefined) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

function districtLine(text: string): Located | null {
  const l = lineOf(text, 'd,');
  const [lat, lng] = [num(l?.[1]), num(l?.[2])];
  if (!l || lat === null || lng === null) return null;
  const box = l.slice(3, 7).map(num);
  return { lat, lng, ...(box.length === 4 && box.every((b) => b !== null) ? { bbox: box as BBox } : {}), approx: false, zoom: LOCATE_ZOOM.district };
}
function point(text: string, tag: string, zoom: number): Located | null {
  const l = lineOf(text, tag);
  const [lat, lng] = [num(l?.[1]), num(l?.[2])];
  return l && lat !== null && lng !== null ? { lat, lng, approx: false, zoom } : null;
}

/**
 * Where to fly the map for a village, sub-district or district, from the district's geo text.
 * A village without OSM coordinates falls back to its sub-district centre, then the district
 * centre, marked `approx`. Pure.
 */
export function locateIn(text: string, kind: Exclude<LocateKind, 'state'>, lgd: string, subLgd?: string): Located | null {
  const d = districtLine(text);
  if (kind === 'district') return d;
  if (kind === 'subdistrict') return point(text, `s${lgd},`, LOCATE_ZOOM.subdistrict) ?? (d && { ...d, bbox: undefined, approx: true, zoom: LOCATE_ZOOM.subdistrict });
  const v = point(text, `${lgd},`, LOCATE_ZOOM.village);
  if (v) return v;
  const s = subLgd ? point(text, `s${subLgd},`, LOCATE_ZOOM.subdistrict) : null;
  if (s) return { ...s, approx: true };
  return d ? { lat: d.lat, lng: d.lng, approx: true, zoom: LOCATE_ZOOM.district } : null;
}

/** A district's box centre from the state outlines (when its geo text is missing). */
export function districtFromPolygons(polys: DistrictPolygons, districtLgd: string): Located | null {
  const d = polys.districts.find((x) => x.lgd === districtLgd);
  if (!d) return null;
  const [w, s, e, n] = d.bbox;
  return { lat: round3((s + n) / 2), lng: round3((w + e) / 2), bbox: d.bbox.map(round3) as BBox, approx: false, zoom: LOCATE_ZOOM.district };
}
