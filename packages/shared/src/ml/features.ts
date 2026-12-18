import type { Crop, CropRegionVariant, SoilType, WaterSource } from '../content';
import type { CellFeatures, SeasonOutlook } from './types';
import { growingMonths } from './baselines';

/**
 * The feature row trained models read (M6). One definition for the Worker, the phone and training
 * (`ml/train/` computes the same names, in the same units). Every value is a number or null
 * (missing → the tree's missing branch). No personal data: plot answers are categories, not ids.
 * Add a feature at the end; never rename or reorder: model files list the names they were trained on.
 */
export const FEATURES = [
  'season_rain_mm', // cell rain over the growing months
  'season_tmax_c', // mean of monthly max temperatures over the growing months
  'season_tmin_c',
  'soil_ph',
  'soil_texture', // index in TEXTURES
  'soil_type', // farmer's answer, index in SOIL_TYPES (null when unknown)
  'elevation_m',
  'slope_deg',
  'irrigated', // 1 when any water source is not rainfed
  'water_capacity', // 0 low, 1 medium, 2 high (best source)
  'water_need', // crop: 0 low, 1 medium, 2 high
  'flood_prone', // 1 / 0
  'duration_days',
  'sow_month', // 1..12
  'season', // 0 zaid, 1 kharif, 2 rabi
  'content_yield_qtl_acre', // content's typical yield
  'district_yield_med5_t_ha', // median of the last 5 years (district_crop_stats)
  'district_yield_last_t_ha',
  'district_years',
  'oni',
  'enso', // -1 la_nina, 0 neutral, 1 el_nino
  'iod', // -1 negative, 0 neutral, 1 positive
] as const;
export type FeatureName = (typeof FEATURES)[number];
export type FeatureRow = Record<FeatureName, number | null>;

export const TEXTURES = [
  'sand',
  'loamy_sand',
  'sandy_loam',
  'loam',
  'silt_loam',
  'silt',
  'sandy_clay_loam',
  'clay_loam',
  'silty_clay_loam',
  'sandy_clay',
  'silty_clay',
  'clay',
  'other',
] as const;
/** Farmer soil answers in the order of the shared `soilType` enum (append only; `unknown` is null). */
export const SOIL_TYPES = [
  'alluvial',
  'black',
  'red',
  'laterite',
  'sandy',
  'clay',
  'loamy',
  'saline',
  'peaty',
] as const;
const LEVEL = { low: 0, medium: 1, high: 2 } as const;
const CAPACITY: Record<WaterSource, number> = {
  canal: 2,
  tubewell: 2,
  borewell: 2,
  pond: 1,
  rainfed: 0,
};
const SEASON = { zaid: 0, kharif: 1, rabi: 2 } as const;

export interface BuildFeaturesInput {
  crop: Pick<Crop, 'waterNeed'>;
  variant: Pick<CropRegionVariant, 'durationDays' | 'season' | 'typicalYieldQtlPerAcre'>;
  plot: { soilType: SoilType; waterSources: WaterSource[]; floodProne?: boolean };
  targetSowDate: string;
  cell?: CellFeatures;
  districtHistory?: { year: number; yieldTHa: number }[];
  outlook?: SeasonOutlook;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const idx = <T extends readonly string[]>(list: T, v: string | undefined) => {
  const i = v === undefined ? -1 : list.indexOf(v);
  return i < 0 ? null : i;
};

export function buildFeatures(input: BuildFeaturesInput): FeatureRow {
  const { crop, variant, plot, cell, outlook } = input;
  const months = growingMonths(input.targetSowDate, variant.durationDays);
  const over = (a?: number[]) => (a ? months.map((m) => a[m]!) : null);
  const rain = over(cell?.rainMmByMonth);
  const tmax = over(cell?.tMaxCByMonth);
  const tmin = over(cell?.tMinCByMonth);
  const hist = [...(input.districtHistory ?? [])].sort((a, b) => b.year - a.year);
  const last5 = hist
    .slice(0, 5)
    .map((h) => h.yieldTHa)
    .sort((a, b) => a - b);
  const med5 = last5.length
    ? last5.length % 2
      ? last5[(last5.length - 1) / 2]!
      : (last5[last5.length / 2 - 1]! + last5[last5.length / 2]!) / 2
    : null;
  return {
    season_rain_mm: rain ? rain.reduce((a, b) => a + b, 0) : null,
    season_tmax_c: tmax ? mean(tmax) : null,
    season_tmin_c: tmin ? mean(tmin) : null,
    soil_ph: cell?.soil.ph ?? null,
    soil_texture: idx(TEXTURES, cell?.soil.texture),
    soil_type: idx(SOIL_TYPES, plot.soilType),
    elevation_m: cell?.elevationM ?? null,
    slope_deg: cell?.slopeDeg ?? null,
    irrigated: plot.waterSources.some((s) => s !== 'rainfed') ? 1 : 0,
    water_capacity: Math.max(0, ...plot.waterSources.map((s) => CAPACITY[s])),
    water_need: LEVEL[crop.waterNeed],
    flood_prone: plot.floodProne ? 1 : 0,
    duration_days: variant.durationDays,
    sow_month: Number(input.targetSowDate.slice(5, 7)),
    season: SEASON[variant.season],
    content_yield_qtl_acre: variant.typicalYieldQtlPerAcre,
    district_yield_med5_t_ha: med5,
    district_yield_last_t_ha: hist[0]?.yieldTHa ?? null,
    district_years: hist.length,
    oni: outlook?.oni ?? null,
    enso: outlook ? (outlook.enso === 'el_nino' ? 1 : outlook.enso === 'la_nina' ? -1 : 0) : null,
    iod: outlook ? (outlook.iod === 'positive' ? 1 : outlook.iod === 'negative' ? -1 : 0) : null,
  };
}

/** How many features are missing (drift and input-missing monitoring, M6/M8). */
export const missingCount = (row: FeatureRow) =>
  FEATURES.reduce((n, f) => n + (row[f] === null ? 1 : 0), 0);
