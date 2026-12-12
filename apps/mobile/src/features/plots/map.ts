/**
 * Map style for F05. TRD §10.4: Esri World Imagery (satellite) once the founder adds an ArcGIS key;
 * until then OpenFreeMap's OSM street style (free, no key, no card), which is the TRD fallback.
 */
export const STREET_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export function mapStyle(): string {
  return STREET_STYLE;
}

/** Centre of India, used until we know where the farmer is. */
export const INDIA_CENTER: [number, number] = [78.9, 22.6];

/** [west, south, east, north] around a boundary, widened so the field fills about half the view. */
export function boundsOf(boundary: { lat: number; lng: number }[]): [number, number, number, number] {
  const lngs = boundary.map((p) => p.lng);
  const lats = boundary.map((p) => p.lat);
  const w = Math.min(...lngs);
  const e = Math.max(...lngs);
  const s = Math.min(...lats);
  const n = Math.max(...lats);
  const padLng = Math.max((e - w) / 2, 0.0005);
  const padLat = Math.max((n - s) / 2, 0.0005);
  return [w - padLng, s - padLat, e + padLng, n + padLat];
}
