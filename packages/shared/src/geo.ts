import { z } from 'zod';
import type { LanguageCode } from './languages';

/**
 * Geography is national from day one: state -> district -> block -> zone.
 * IDs follow LGD (Local Government Directory) codes where they exist, so data
 * from government sources joins cleanly. States use ISO 3166-2:IN suffixes.
 */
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

export type StateId = (typeof STATES)[number]['id'];
export const stateId = z.enum(STATES.map((s) => s.id) as [StateId, ...StateId[]]);

export function defaultLanguageForState(state: StateId | undefined): LanguageCode {
  return STATES.find((s) => s.id === state)?.defaultLanguage ?? 'hi';
}

/**
 * Local land units. A bigha differs by state (and sometimes by district), so
 * conversions are per state and the console can override them per district.
 * Values are acres per unit.
 */
export const LAND_UNITS = {
  acre: { label: 'acre', acres: 1 },
  hectare: { label: 'hectare', acres: 2.47105 },
  killa: { label: 'killa', acres: 1 }, // Punjab, Haryana
  kanal: { label: 'kanal', acres: 0.125 },
  guntha: { label: 'guntha', acres: 0.025 }, // Maharashtra, Gujarat
  bigha_up: { label: 'bigha', acres: 0.625 }, // UP (pucca bigha, varies)
  bigha_br: { label: 'bigha', acres: 0.625 }, // Bihar (varies by district)
  bigha_as: { label: 'bigha', acres: 0.33 }, // Assam
  bigha_gj: { label: 'bigha', acres: 0.4 }, // Gujarat
  bigha_wb: { label: 'bigha', acres: 0.33 }, // West Bengal
} as const;

export type LandUnit = keyof typeof LAND_UNITS;
export const landUnit = z.enum(Object.keys(LAND_UNITS) as [LandUnit, ...LandUnit[]]);

export const DEFAULT_LAND_UNIT: Partial<Record<StateId, LandUnit>> = {
  PB: 'killa',
  HR: 'killa',
  UP: 'bigha_up',
  BR: 'bigha_br',
  AS: 'bigha_as',
  GJ: 'bigha_gj',
  WB: 'bigha_wb',
  MH: 'guntha',
};

export function acresToUnit(acres: number, unit: LandUnit): number {
  return acres / LAND_UNITS[unit].acres;
}

export function unitToAcres(value: number, unit: LandUnit): number {
  return value * LAND_UNITS[unit].acres;
}

/** H3 resolution for weather cells and zones (res 7 is about 5 km²). */
export const H3_WEATHER_RES = 7;
