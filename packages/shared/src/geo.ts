import { z } from 'zod';
import { area as turfArea } from '@turf/area';
import { centroid as turfCentroid } from '@turf/centroid';
import { kinks } from '@turf/kinks';
import { polygon } from '@turf/helpers';
import { latLngToCell } from 'h3-js';
import ngeohash from 'ngeohash';
import type { LanguageCode } from './languages';
import type { LatLng } from './primitives';

/**
 * Geography is national: state -> district -> village. District and village
 * lists come from the content bundle; state IDs are ISO 3166-2:IN suffixes.
 */
export const stateId = z.string().min(1).max(8);
export type StateId = z.infer<typeof stateId>;

/** States we know a default language and land unit for. Others fall back to Hindi and acres. */
export const STATES = [
  { id: 'PB', name: 'Punjab', defaultLanguage: 'pa' },
  { id: 'HR', name: 'Haryana', defaultLanguage: 'hi' },
  { id: 'UP', name: 'Uttar Pradesh', defaultLanguage: 'hi' },
  { id: 'BR', name: 'Bihar', defaultLanguage: 'hi' },
  { id: 'JH', name: 'Jharkhand', defaultLanguage: 'hi' },
  { id: 'MP', name: 'Madhya Pradesh', defaultLanguage: 'hi' },
  { id: 'GJ', name: 'Gujarat', defaultLanguage: 'gu' },
  { id: 'MH', name: 'Maharashtra', defaultLanguage: 'mr' },
  { id: 'WB', name: 'West Bengal', defaultLanguage: 'bn' },
  { id: 'AS', name: 'Assam', defaultLanguage: 'as' },
  { id: 'ML', name: 'Meghalaya', defaultLanguage: 'en' },
  { id: 'MZ', name: 'Mizoram', defaultLanguage: 'en' },
  { id: 'RJ', name: 'Rajasthan', defaultLanguage: 'hi' },
  { id: 'CT', name: 'Chhattisgarh', defaultLanguage: 'hi' },
] as const satisfies ReadonlyArray<{ id: string; name: string; defaultLanguage: LanguageCode }>;

export function defaultLanguageForState(state: string | undefined): LanguageCode {
  return STATES.find((s) => s.id === state)?.defaultLanguage ?? 'hi';
}

// ---------------------------------------------------------------- land units

export const LOCAL_UNITS = ['acre', 'bigha', 'killa', 'guntha', 'katha'] as const;
export const localUnit = z.enum(LOCAL_UNITS);
export type LocalUnit = z.infer<typeof localUnit>;

/**
 * Acres per local unit. Bigha and katha differ by state (and by district);
 * the console will override them per district later.
 */
const ACRES_PER_UNIT: Record<LocalUnit, { base: number; byState?: Record<string, number> }> = {
  acre: { base: 1 },
  guntha: { base: 1 / 40 }, // 40 guntha = 1 acre
  killa: { base: 1 }, // PLACEHOLDER — founder to verify (Punjab/Haryana)
  // PLACEHOLDER — founder to verify every bigha value
  bigha: { base: 0.625, byState: { UP: 0.625, BR: 0.625, AS: 0.33, GJ: 0.4, WB: 0.33 } },
  // PLACEHOLDER — founder to verify (taken as 1/20 bigha)
  katha: { base: 0.625 / 20, byState: { BR: 0.625 / 20, AS: 0.33 / 5, WB: 0.33 / 20 } },
};

const DEFAULT_UNIT: Record<string, LocalUnit> = {
  PB: 'killa',
  HR: 'killa',
  UP: 'bigha',
  BR: 'bigha',
  AS: 'bigha',
  GJ: 'bigha',
  WB: 'bigha',
  MH: 'guntha',
};

export function defaultLocalUnit(state: string | undefined): LocalUnit {
  return (state && DEFAULT_UNIT[state]) || 'acre';
}

export function acresPerUnit(unit: LocalUnit, state?: string): number {
  const u = ACRES_PER_UNIT[unit];
  return (state && u.byState?.[state]) || u.base;
}

export function acresToLocal(acres: number, unit: LocalUnit, state?: string): number {
  return acres / acresPerUnit(unit, state);
}

export function localToAcres(value: number, unit: LocalUnit, state?: string): number {
  return value * acresPerUnit(unit, state);
}

// ---------------------------------------------------------------- plot geometry

export const SQ_M_PER_ACRE = 4046.8564224;
/** H3 resolution for weather cells and zones (about 5 km²). */
export const H3_RES = 7;
export const GEOHASH_PRECISION = 7;
export const MIN_PLOT_ACRES = 0.01;
export const MAX_PLOT_ACRES = 500;
/** Request locations are stored to 5 decimals (about 1 m). */
export const COORD_DECIMALS = 5;

function toPolygon(boundary: LatLng[]) {
  const ring = boundary.map((p) => [p.lng, p.lat]);
  ring.push([boundary[0]!.lng, boundary[0]!.lat]);
  return polygon([ring]);
}

/** Plot area in acres. The boundary is an open ring (first point not repeated). */
export function areaAcres(boundary: LatLng[]): number {
  if (boundary.length < 3) return 0;
  return turfArea(toPolygon(boundary)) / SQ_M_PER_ACRE;
}

export function centroidOf(boundary: LatLng[]): LatLng {
  const [lng, lat] = turfCentroid(toPolygon(boundary)).geometry.coordinates as [number, number];
  return { lat, lng };
}

export type PlotProblem = 'too_few_points' | 'self_intersecting' | 'too_small' | 'too_large';

/** Checks a boundary before saving (TRD §10.3). Returns the first problem found, or null. */
export function plotProblem(boundary: LatLng[]): PlotProblem | null {
  if (boundary.length < 3) return 'too_few_points';
  if (kinks(toPolygon(boundary)).features.length > 0) return 'self_intersecting';
  const acres = areaAcres(boundary);
  if (acres < MIN_PLOT_ACRES) return 'too_small';
  if (acres > MAX_PLOT_ACRES) return 'too_large';
  return null;
}

export function h3CellFor(p: LatLng): string {
  return latLngToCell(p.lat, p.lng, H3_RES);
}

export function geohashFor(p: LatLng): string {
  return ngeohash.encode(p.lat, p.lng, GEOHASH_PRECISION);
}

export function roundCoord(n: number, decimals = COORD_DECIMALS): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export interface PlotGeometry {
  areaAcres: number;
  areaLocal: number;
  localUnit: LocalUnit;
  centroid: LatLng;
  h3Cell: string;
  geohash: string;
}

/** Everything a plot document derives from its boundary. Call after `plotProblem` returns null. */
export function plotGeometry(
  boundary: LatLng[],
  state?: string,
  unit = defaultLocalUnit(state),
): PlotGeometry {
  const acres = areaAcres(boundary);
  const centroid = centroidOf(boundary);
  return {
    areaAcres: acres,
    areaLocal: acresToLocal(acres, unit, state),
    localUnit: unit,
    centroid,
    h3Cell: h3CellFor(centroid),
    geohash: geohashFor(centroid),
  };
}
