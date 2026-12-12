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
