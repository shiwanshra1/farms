import simplify from '@turf/simplify';
import { lineString } from '@turf/helpers';
import {
  acresToLocal,
  areaAcres,
  defaultLocalUnit,
  plotGeometry,
  plotProblem,
  roundCoord,
  type LatLng,
  type LocalUnit,
  type PlotGeometry,
  type PlotProblem,
} from '@anvaddya/shared';

/** TRD §10.4: walk mode drops GPS fixes less accurate than this. */
export const MAX_ACCURACY_M = 15;
/** TRD §10.4: the walked line is simplified with this tolerance. */
export const SIMPLIFY_M = 2;
/** About 111 km per degree of latitude. */
const M_PER_DEG = 111_320;

export interface Fix {
  lat: number;
  lng: number;
  /** Metres, as the phone reports it; null when unknown. */
  accuracy: number | null;
}

/** Walk mode: keep a fix only when the phone says it is accurate to 15 m or better. */
export function acceptFix(fix: Fix): boolean {
  return fix.accuracy !== null && fix.accuracy <= MAX_ACCURACY_M;
}

export const toPoint = (p: { lat: number; lng: number }): LatLng => ({ lat: roundCoord(p.lat), lng: roundCoord(p.lng) });

/**
 * Smooths a walked boundary (GPS wobble makes tiny zig-zags that can cross). Keeps at least 3
 * points; tap-mode boundaries are never simplified.
 */
export function simplifyWalk(points: LatLng[]): LatLng[] {
  if (points.length <= 3) return points;
  const line = lineString(points.map((p) => [p.lng, p.lat]));
  const out = simplify(line, { tolerance: SIMPLIFY_M / M_PER_DEG, highQuality: true }).geometry.coordinates.map(
    ([lng, lat]) => ({ lat: lat!, lng: lng! }),
  );
  return out.length >= 3 ? out : points;
}

export interface LiveArea {
  acres: number;
  local: number;
  unit: LocalUnit;
}

/** Area shown while drawing, in acres and the state's local unit. */
export function liveArea(points: LatLng[], stateId?: string): LiveArea {
  const unit = defaultLocalUnit(stateId);
  const acres = areaAcres(points);
  return { acres, local: acresToLocal(acres, unit, stateId), unit };
}

export type DrawCheck = { ok: true; geometry: PlotGeometry } | { ok: false; problem: PlotProblem };

/** The check run on Save plot. */
export function checkPlot(points: LatLng[], stateId?: string): DrawCheck {
  const problem = plotProblem(points);
  return problem ? { ok: false, problem } : { ok: true, geometry: plotGeometry(points, stateId) };
}

/** One decimal under 10, otherwise whole numbers ("0.4", "2.5", "12"). */
export function formatArea(n: number): string {
  if (n > 0 && n < 0.1) return n.toFixed(2);
  return n < 10 ? n.toFixed(1) : Math.round(n).toString();
}

/**
 * GeoJSON for the map: the filled area, the outline and the corner dots. The outline is its own
 * line (closed when 3+ points) because MapLibre does not draw a polygon whose edges cross, and
 * the farmer needs to see the crossing to fix it.
 */
export function drawingGeoJSON(points: LatLng[]): GeoJSON.FeatureCollection {
  const coords = points.map((p) => [p.lng, p.lat]);
  const features: GeoJSON.Feature[] = coords.map((c, i) => ({
    type: 'Feature',
    properties: { kind: 'corner', i },
    geometry: { type: 'Point', coordinates: c },
  }));
  const ring = coords.length >= 3 ? [...coords, coords[0]!] : coords;
  if (coords.length >= 2) {
    features.unshift({ type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString', coordinates: ring } });
  }
  if (coords.length >= 3) {
    features.unshift({ type: 'Feature', properties: { kind: 'area' }, geometry: { type: 'Polygon', coordinates: [ring] } });
  }
  return { type: 'FeatureCollection', features };
}

/** Walk mode signal strength from the phone's accuracy (metres): shown as an icon and a word. */
export type GpsSignal = 'good' | 'ok' | 'weak' | 'none';
export function gpsSignal(accuracy: number | null): GpsSignal {
  if (accuracy === null) return 'none';
  if (accuracy <= 5) return 'good';
  if (accuracy <= 10) return 'ok';
  if (accuracy <= MAX_ACCURACY_M) return 'weak';
  return 'none';
}

/** Metres between two points (equirectangular; fine at field size). */
export function metresBetween(a: LatLng, b: LatLng): number {
  const x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180)) * M_PER_DEG;
  const y = (b.lat - a.lat) * M_PER_DEG;
  return Math.hypot(x, y);
}

/** Fastest a farmer walks a boundary (m/s, ~10 km/h). A fix needing more speed is a GPS jump. */
export const MAX_WALK_MPS = 3;
export function isJump(prev: { p: LatLng; at: number } | null, next: LatLng, at: number): boolean {
  if (!prev) return false;
  const secs = Math.max(1, (at - prev.at) / 1000);
  return metresBetween(prev.p, next) / secs > MAX_WALK_MPS;
}

/** Back at the start: within this many metres of the first point… */
export const CLOSE_M = 8;
/** …after having been at least this far away from it (so standing still never closes the field). */
export const LEFT_START_M = 30;
export function backAtStart(points: LatLng[], here: LatLng): boolean {
  if (points.length < 4) return false;
  const start = points[0]!;
  const wentAway = points.some((p) => metresBetween(start, p) >= LEFT_START_M);
  return wentAway && metresBetween(start, here) <= CLOSE_M;
}

/**
 * A34 Edit boundary: the fields a plot doc derives from its boundary, recomputed together so area,
 * local area, centroid, H3 cell and geohash never disagree with the new shape.
 */
export function boundaryPatch(points: LatLng[], g: PlotGeometry) {
  return {
    boundary: points,
    areaAcres: g.areaAcres,
    areaLocal: g.areaLocal,
    localUnit: g.localUnit,
    centroid: g.centroid,
    h3Cell: g.h3Cell,
    geohash: g.geohash,
  };
}
