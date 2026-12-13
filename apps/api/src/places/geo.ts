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
    const [l, a, b] = line.split(',');
    const vlat = Number(a);
    const vlng = Number(b);
    if (!l || !Number.isFinite(vlat) || !Number.isFinite(vlng)) continue;
    out.push({ lgd: l, distanceKm: Math.round(haversineKm(lat, lng, vlat, vlng) * 10) / 10 });
  }
  return out.sort((x, y) => x.distanceKm - y.distanceKm || x.lgd.localeCompare(y.lgd)).slice(0, k);
}
