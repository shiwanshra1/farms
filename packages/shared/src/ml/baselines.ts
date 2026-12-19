import type {
  Crop,
  CropRegionVariant,
  RiskCalendarEntry,
  SoilType,
  Threat,
  WaterSource,
} from '../content';
import type { PriceForecast } from '../forecast';
import type { CellFeatures, Prediction, Quantiles, SeasonOutlook } from './types';

/**
 * Phase 2 M2: rule-based baselines for M-SUIT, M-YIELD, M-PRICE, M-RISK and M-PROFIT (spec §6.2, §6.5).
 * Pure and deterministic, so the Worker and the phone give the same answer. A trained model replaces one only
 * behind the same function shape (M3). Every result carries a range, reason keys and its model version.
 */
export const BASELINE_VERSIONS = {
  suitability: 'suit-base@1',
  yield: 'yield-base@1',
  price: 'price-base@1',
  risk: 'risk-base@1',
  profit: 'profit-base@1',
} as const;

type Level = 'low' | 'medium' | 'high';
const RANK: Record<Level, number> = { low: 0, medium: 1, high: 2 };

/**
 * PLACEHOLDER — founder and an agronomist to verify. Thresholds and factors the docs do not give.
 * They move to content `ml/weights.json` (C12) so they can change without a release.
 */
export const BASELINE = {
  /** Water a source supplies; the best source on the plot counts (same as the B5 engine). */
  waterCapacity: {
    canal: 'high',
    tubewell: 'high',
    borewell: 'high',
    pond: 'medium',
    rainfed: 'low',
  } satisfies Record<WaterSource, Level>,
  /** Growing-season rain (mm) a rainfed crop of each water need wants. */
  rainfedRainMm: { low: 300, medium: 500, high: 800 } satisfies Record<Level, number>,
  /** Monthly mean max temperature that starts heat stress, by heat tolerance (°C). */
  heatStressC: { low: 35, medium: 38, high: 41 } satisfies Record<Level, number>,
  /** Monthly mean min temperature that risks frost damage, by frost tolerance (°C). */
  frostRiskC: { low: 8, medium: 5, high: 2 } satisfies Record<Level, number>,
  /** Suitability factor when the plot is flood-prone, by flood tolerance. */
  floodProneFactor: { low: 0.3, medium: 0.7, high: 1 } satisfies Record<Level, number>,
  soilUnknown: 0.6,
  soilOther: 0.35,
  /** Share of a threat's damage a crop shrugs off. */
  tolerance: { low: 0, medium: 0.5, high: 0.8 } satisfies Record<Level, number>,
  /** Share of the crop lost when a threat hits an intolerant crop. */
  lossFraction: {
    flood: 0.6,
    heavy_rain: 0.25,
    hail: 0.35,
    cyclone: 0.5,
    frost: 0.3,
    heatwave: 0.2,
    dry_spell: 0.3,
    high_wind: 0.15,
    pest: 0.2,
  } satisfies Record<Threat, number>,
  /** Outlook multipliers on a threat's yearly chance. */
  outlook: {
    el_nino: { dry_spell: 1.3, heatwave: 1.15, heavy_rain: 0.85, flood: 0.85 },
    la_nina: { dry_spell: 0.8, heavy_rain: 1.15, flood: 1.2 },
    iod_positive: { dry_spell: 0.9, heavy_rain: 1.05 },
    iod_negative: { dry_spell: 1.1 },
  } as Record<string, Partial<Record<Threat, number>>>,
  /** Monsoon-season yield factor for rainfed kharif crops by ENSO phase. */
  outlookYield: { el_nino: 0.9, la_nina: 1.03, neutral: 1 },
  /** Yield range when the district has too little history (fraction of P50). */
  yieldSpreadDefault: 0.25,
  /** Price range when there is no forecast (fraction of the median). */
  priceSpreadDefault: 0.2,
  /** §6.5 score weights (sum 1 before the care penalty). */
  weights: {
    suitability: 0.3,
    profit: 0.3,
    safety: 0.2,
    marketDepth: 0.1,
    rotation: 0.1,
    careBurden: 0.1,
  },
  /** History needed before district yields replace the content figure. */
  minHistoryYears: 3,
  historyYears: 5,
};

/** Every reason key the baselines can return; the app shows them in the farmer's language (B15). */
export const BASELINE_REASONS = [
  'soil_good',
  'soil_unknown',
  'soil_poor',
  'water_ok',
  'water_too_little',
  'rain_enough',
  'rain_short',
  'heat_ok',
  'heat_stress',
  'frost_risk',
  'flood_prone_ok',
  'flood_prone_bad',
  'ph_ok',
  'ph_off',
  'yield_district_history',
  'yield_content_figure',
  'yield_outlook_el_nino',
  'yield_outlook_la_nina',
  'price_forecast',
  'price_median',
  'price_missing',
  'risk_low',
  'risk_flood',
  'risk_heavy_rain',
  'risk_hail',
  'risk_cyclone',
  'risk_frost',
  'risk_heatwave',
  'risk_dry_spell',
  'risk_high_wind',
  'risk_pest',
  'outlook_el_nino',
  'outlook_la_nina',
  'profit_high',
  'profit_low',
  'loss_likely',
  'rotation',
  'care_heavy',
] as const;
export type BaselineReason = (typeof BASELINE_REASONS)[number];

/**
 * Reason keys a farmer sees on a ranked crop (the plan engine keeps only these; B15). The app has a
 * sentence for each as `plan.reason_<key>` in en/hi/mr (tested there). Other model reasons, such
 * as which yield source was used, stay in the model output.
 */
export const FARMER_REASONS = [
  'water_ok',
  'water_too_little',
  'rain_enough',
  'rain_short',
  'heat_stress',
  'frost_risk',
  'flood_prone_bad',
  'ph_off',
  'soil_good',
  'soil_unknown',
  'soil_poor',
  'risk_low',
  'risk_flood',
  'risk_heavy_rain',
  'risk_hail',
  'risk_cyclone',
  'risk_frost',
  'risk_heatwave',
  'risk_dry_spell',
  'risk_high_wind',
  'risk_pest',
  'outlook_el_nino',
  'outlook_la_nina',
  'margin_high',
  'loss_likely',
  'rotation',
  'rotation_good',
  'rotation_avoid',
  'failed_before',
] as const;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// ---------------------------------------------------------------- growing months and windows

const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
/** Day of a 365-day year, 0-based, from 'MM-DD'. */
export function dayOfYear(md: string): number {
  const [m, d] = md.split('-').map(Number) as [number, number];
  return CUM[m - 1]! + Math.min(d, m === 2 ? 28 : 31) - 1;
}
const monthOfDay = (day: number) => {
  const d = ((day % 365) + 365) % 365;
  let m = 11;
  while (CUM[m]! > d) m--;
  return m;
};
/** Month indexes (0 = January) a crop sown on `sowDate` (YYYY-MM-DD) is in the field. */
export function growingMonths(sowDate: string, durationDays: number): number[] {
  const s = dayOfYear(sowDate.slice(5, 10));
  const out: number[] = [];
  for (let d = s; d <= s + durationDays; d += 15) {
    const m = monthOfDay(d);
    if (!out.includes(m)) out.push(m);
  }
  const last = monthOfDay(s + durationDays);
  if (!out.includes(last)) out.push(last);
  return out;
}
/** Does the growing period overlap a month-day window in any year? */
export function overlapsWindow(
  sowDate: string,
  durationDays: number,
  w: { from: string; to: string },
): boolean {
  const s = dayOfYear(sowDate.slice(5, 10));
  const e = s + durationDays;
  const a = dayOfYear(w.from);
  let b = dayOfYear(w.to);
  if (b < a) b += 365;
  return [-1, 0, 1].some((k) => s <= b + 365 * k && e >= a + 365 * k);
}

// ---------------------------------------------------------------- M-SUIT

/** Optional crop requirement ranges (content C12, PLACEHOLDER until verified). */
export interface CropRequirements {
  ph?: { min: number; max: number };
}

export interface SuitabilityInput {
  crop: Crop;
  variant: CropRegionVariant;
  plot: { soilType: SoilType; waterSources: WaterSource[]; floodProne?: boolean };
  targetSowDate: string;
  cell?: CellFeatures;
  requirements?: CropRequirements;
}

const TEXTURE_SOIL: Partial<Record<NonNullable<CellFeatures['soil']['texture']>, SoilType>> = {
  sand: 'sandy',
  loamy_sand: 'sandy',
  sandy_loam: 'loamy',
  loam: 'loamy',
  silt_loam: 'loamy',
  silt: 'loamy',
  sandy_clay_loam: 'loamy',
  clay_loam: 'clay',
  silty_clay_loam: 'clay',
  sandy_clay: 'clay',
  silty_clay: 'clay',
  clay: 'clay',
};

function waterCapacity(sources: WaterSource[]): Level {
  return sources.reduce<Level>(
    (best, s) => (RANK[BASELINE.waterCapacity[s]] > RANK[best] ? BASELINE.waterCapacity[s] : best),
    'low',
  );
}

/** 0..1 suitability: the product of per-factor fits, so one bad factor pulls the whole score down. */
export function suitabilityBaseline(input: SuitabilityInput): Prediction {
  const { crop, variant, plot, cell, requirements } = input;
  const reasons: BaselineReason[] = [];
  const factors: number[] = [];
  let known = 0;

  // Soil: the farmer's answer first, else the soil the cell's texture suggests.
  const soil =
    plot.soilType !== 'unknown'
      ? plot.soilType
      : cell?.soil.texture
        ? TEXTURE_SOIL[cell.soil.texture]
        : undefined;
  if (!soil) {
    factors.push(BASELINE.soilUnknown);
    reasons.push('soil_unknown');
  } else {
    known++;
    const ok = crop.soils.includes(soil);
    factors.push(ok ? 1 : BASELINE.soilOther);
    reasons.push(ok ? 'soil_good' : 'soil_poor');
  }

  // Water: sources first; a rainfed plot also needs the season's rain.
  const capacity = waterCapacity(plot.waterSources);
  const months = growingMonths(input.targetSowDate, variant.durationDays);
  if (RANK[crop.waterNeed] > RANK[capacity]) {
    const rain = cell?.rainMmByMonth
      ? months.reduce((n, m) => n + cell.rainMmByMonth![m]!, 0)
      : undefined;
    const want = BASELINE.rainfedRainMm[crop.waterNeed];
    if (rain !== undefined) {
      known++;
      const fit = clamp01(rain / want);
      factors.push(Math.max(0.15, fit));
      reasons.push(fit >= 0.9 ? 'rain_enough' : 'rain_short');
    } else {
      factors.push(0.4);
      reasons.push('water_too_little');
    }
  } else {
    factors.push(1);
    reasons.push('water_ok');
  }

  // Heat and frost from the cell's monthly normals over the growing months.
  if (cell?.tMaxCByMonth) {
    known++;
    const hottest = Math.max(...months.map((m) => cell.tMaxCByMonth![m]!));
    const limit = BASELINE.heatStressC[crop.heatTolerance];
    const fit = hottest <= limit ? 1 : clamp01(1 - (hottest - limit) / 6);
    factors.push(Math.max(0.2, fit));
    reasons.push(fit === 1 ? 'heat_ok' : 'heat_stress');
  }
  if (cell?.tMinCByMonth) {
    const coldest = Math.min(...months.map((m) => cell.tMinCByMonth![m]!));
    const limit = BASELINE.frostRiskC[crop.frostTolerance];
    if (coldest < limit) {
      factors.push(Math.max(0.3, clamp01(1 - (limit - coldest) / 8)));
      reasons.push('frost_risk');
    }
  }

  if (plot.floodProne) {
    const f = BASELINE.floodProneFactor[crop.floodTolerance];
    factors.push(f);
    reasons.push(f >= 0.7 ? 'flood_prone_ok' : 'flood_prone_bad');
  }

  if (requirements?.ph && cell?.soil.ph !== undefined) {
    known++;
    const { min, max } = requirements.ph;
    const off =
      cell.soil.ph < min ? min - cell.soil.ph : cell.soil.ph > max ? cell.soil.ph - max : 0;
    factors.push(off === 0 ? 1 : Math.max(0.3, 1 - off / 2));
    reasons.push(off === 0 ? 'ph_ok' : 'ph_off');
  }

  const value = round(
    factors.reduce((a, b) => a * b, 1),
    3,
  );
  const spread = 0.15 - 0.025 * Math.min(4, known);
  return {
    value,
    range: {
      p10: round(clamp01(value - spread), 3),
      p50: value,
      p90: round(clamp01(value + spread), 3),
    },
    confidence: round(0.3 + 0.1 * Math.min(4, known), 2),
    reasons: reasons.slice(0, 6),
    modelVersion: BASELINE_VERSIONS.suitability,
  };
}

// ---------------------------------------------------------------- M-YIELD

export interface YieldInput {
  variant: CropRegionVariant;
  suitability: number;
  /** District yields of this crop and season, t/ha by crop year (D1 district_crop_stats). */
  districtHistory?: { year: number; yieldTHa: number }[];
  outlook?: SeasonOutlook;
  irrigated: boolean;
}

/** t/ha → quintal/acre. */
export const T_HA_TO_QTL_ACRE = 10 / 2.4710538;

function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  return sorted[lo]! + (sorted[Math.ceil(i)]! - sorted[lo]!) * (i - lo);
}

/** Yield in quintal/acre: district 5-year median × suitability factor × outlook factor (§6.2). */
export function yieldBaseline(input: YieldInput): Prediction {
  const reasons: BaselineReason[] = [];
  const hist = [...(input.districtHistory ?? [])]
    .filter((h) => h.yieldTHa > 0)
    .sort((a, b) => b.year - a.year)
    .slice(0, BASELINE.historyYears)
    .map((h) => h.yieldTHa * T_HA_TO_QTL_ACRE)
    .sort((a, b) => a - b);
  let base: number;
  let lowF = 1 - BASELINE.yieldSpreadDefault;
  let highF = 1 + BASELINE.yieldSpreadDefault;
  if (hist.length >= BASELINE.minHistoryYears) {
    base = quantile(hist, 0.5);
    lowF = Math.min(lowF, quantile(hist, 0.1) / base);
    highF = Math.max(1.05, quantile(hist, 0.9) / base);
    reasons.push('yield_district_history');
  } else {
    base = input.variant.typicalYieldQtlPerAcre;
    reasons.push('yield_content_figure');
  }
  const suitF = 0.6 + 0.4 * clamp01(input.suitability);
  let outlookF = 1;
  if (input.outlook && !input.irrigated && input.variant.season === 'kharif') {
    outlookF = BASELINE.outlookYield[input.outlook.enso];
    if (input.outlook.enso !== 'neutral')
      reasons.push(
        input.outlook.enso === 'el_nino' ? 'yield_outlook_el_nino' : 'yield_outlook_la_nina',
      );
  }
  const p50 = round(base * suitF * outlookF, 1);
  return {
    value: p50,
    range: { p10: round(p50 * lowF, 1), p50, p90: round(p50 * highF, 1) },
    confidence: hist.length >= BASELINE.minHistoryYears ? 0.6 : 0.35,
    reasons,
    modelVersion: BASELINE_VERSIONS.yield,
  };
}

// ---------------------------------------------------------------- M-PRICE

/** ₹/quintal at harvest: the existing seasonal forecast for the harvest month, else the bundle median ± spread. */
export function priceBaseline(input: {
  harvestMonth: string;
  forecast?: PriceForecast;
  medianRsPerQtl?: number;
}): Prediction {
  const point = input.forecast?.points.find((p) => p.period.slice(0, 7) === input.harvestMonth);
  if (point) {
    return {
      value: point.mid,
      range: {
        p10: Math.min(point.p10, point.mid),
        p50: point.mid,
        p90: Math.max(point.p90, point.mid),
      },
      confidence: input.forecast!.yearsUsed >= 3 ? 0.6 : 0.4,
      reasons: ['price_forecast'],
      modelVersion: `${BASELINE_VERSIONS.price}+${input.forecast!.method}`,
    };
  }
  const m = input.medianRsPerQtl ?? 0;
  const s = BASELINE.priceSpreadDefault;
  return {
    value: m,
    range: { p10: Math.round(m * (1 - s)), p50: m, p90: Math.round(m * (1 + s)) },
    confidence: m ? 0.3 : 0,
    reasons: [m ? 'price_median' : 'price_missing'],
    modelVersion: BASELINE_VERSIONS.price,
  };
}

// ---------------------------------------------------------------- M-RISK

export interface RiskInput {
  crop: Crop;
  variant: CropRegionVariant;
  targetSowDate: string;
  /** Risk calendar entries of the plot's district. */
  calendar: RiskCalendarEntry[];
  floodProne?: boolean;
  outlook?: SeasonOutlook;
}
export interface RiskOutput extends Prediction {
  /** Chance per threat this season, 0..1, after tolerance and outlook. */
  byThreat: Partial<Record<Threat, number>>;
  /** Expected share of the crop lost, 0..1 (value). */
  expectedLoss: number;
  mainThreat: Threat | null;
}

function toleranceFor(crop: Crop, threat: Threat): Level | null {
  switch (threat) {
    case 'flood':
    case 'heavy_rain':
      return crop.floodTolerance;
    case 'heatwave':
      return crop.heatTolerance;
    case 'frost':
      return crop.frostTolerance;
    case 'dry_spell':
      return (['high', 'medium', 'low'] as const)[RANK[crop.waterNeed]]!;
    default:
      return null;
  }
}

/** Risk calendar frequency × (1 − tolerance), adjusted by the outlook table (PRD §8 rule 4, spec §6.2). */
export function riskBaseline(input: RiskInput): RiskOutput {
  const byThreat: Partial<Record<Threat, number>> = {};
  const reasons: BaselineReason[] = [];
  const o = input.outlook;
  const mult = (t: Threat) =>
    (o && o.enso !== 'neutral' ? (BASELINE.outlook[o.enso]?.[t] ?? 1) : 1) *
    (o && o.iod !== 'neutral' ? (BASELINE.outlook[`iod_${o.iod}`]?.[t] ?? 1) : 1);

  let main: Threat | null = null;
  let mainP = 0;
  for (const w of input.calendar) {
    if (!overlapsWindow(input.targetSowDate, input.variant.durationDays, w.window)) continue;
    let p = w.annualProbability;
    if (input.floodProne && w.threat === 'flood') p = Math.max(p, 0.8);
    p = clamp01(p * mult(w.threat));
    const tol = toleranceFor(input.crop, w.threat);
    const hit = p * (1 - (tol ? BASELINE.tolerance[tol] : 0));
    byThreat[w.threat] = round(Math.max(byThreat[w.threat] ?? 0, hit), 3);
    if (hit > mainP) {
      mainP = hit;
      main = w.threat;
    }
  }
  // Threats are treated as independent: the crop survives each one it is not hit by.
  let survive = 1;
  for (const [t, p] of Object.entries(byThreat) as [Threat, number][])
    survive *= 1 - p * BASELINE.lossFraction[t];
  const expectedLoss = round(1 - survive, 3);
  if (main) reasons.push(`risk_${main}` as BaselineReason);
  else reasons.push('risk_low');
  if (o?.enso === 'el_nino') reasons.push('outlook_el_nino');
  if (o?.enso === 'la_nina') reasons.push('outlook_la_nina');
  const range: Quantiles = {
    p10: round(expectedLoss * 0.6, 3),
    p50: expectedLoss,
    p90: round(Math.min(1, expectedLoss * 1.6), 3),
  };
  return {
    value: expectedLoss,
    range,
    confidence: input.calendar.length ? 0.45 : 0.2,
    reasons,
    modelVersion: BASELINE_VERSIONS.risk,
    byThreat,
    expectedLoss,
    mainThreat: main,
  };
}

// ---------------------------------------------------------------- M-PROFIT and ranking

export interface ProfitInput {
  variantId: string;
  cropId: string;
  suitability: Prediction;
  yieldQtlPerAcre: Prediction;
  priceRsPerQtl: Prediction;
  risk: RiskOutput;
  costPerAcreRs: number;
  areaAcres: number;
  /** 0..1: how deep the local market is (mandi arrivals); 0.5 when unknown. */
  marketDepth?: number;
  /** Same crop as last season. */
  repeatsLastSeason?: boolean;
  durationDays: number;
}
export interface RankedOption {
  variantId: string;
  cropId: string;
  score: number;
  /** ₹ for the whole area. */
  profit: Quantiles;
  riskAdjustedProfit: number;
  expectedLoss: number;
  suitability: number;
  reasons: string[];
  modelVersions: Record<'suitability' | 'yield' | 'price' | 'risk' | 'profit', string>;
}

/** §6.5: profit range, risk-adjusted profit and a 0..100 score; options come back best first. */
export function rankOptions(options: ProfitInput[]): RankedOption[] {
  const w = BASELINE.weights;
  const rows = options.map((o) => {
    const y = o.yieldQtlPerAcre.range ?? {
      p10: o.yieldQtlPerAcre.value,
      p50: o.yieldQtlPerAcre.value,
      p90: o.yieldQtlPerAcre.value,
    };
    const p = o.priceRsPerQtl.range ?? {
      p10: o.priceRsPerQtl.value,
      p50: o.priceRsPerQtl.value,
      p90: o.priceRsPerQtl.value,
    };
    const cost = o.costPerAcreRs * o.areaAcres;
    const profit = {
      p10: Math.round(y.p10 * p.p10 * o.areaAcres - cost),
      p50: Math.round(y.p50 * p.p50 * o.areaAcres - cost),
      p90: Math.round(y.p90 * p.p90 * o.areaAcres - cost),
    };
    const riskAdjustedProfit = Math.round(profit.p50 * (1 - o.risk.expectedLoss));
    return { o, profit, riskAdjustedProfit };
  });
  const best = Math.max(1, ...rows.map((r) => r.riskAdjustedProfit));
  const ranked = rows.map(({ o, profit, riskAdjustedProfit }) => {
    const reasons = [...o.suitability.reasons.slice(0, 2), ...o.risk.reasons.slice(0, 1)];
    const profitFit = clamp01(riskAdjustedProfit / best);
    if (profitFit >= 0.75) reasons.push('profit_high');
    if (profit.p50 <= 0) reasons.push('profit_low');
    if (o.risk.expectedLoss >= 0.25) reasons.push('loss_likely');
    if (o.repeatsLastSeason) reasons.push('rotation');
    const care = clamp01((o.durationDays - 90) / 210);
    if (care >= 0.5) reasons.push('care_heavy');
    const score =
      w.suitability * o.suitability.value +
      w.profit * profitFit +
      w.safety * (1 - o.risk.expectedLoss) +
      w.marketDepth * (o.marketDepth ?? 0.5) +
      w.rotation * (o.repeatsLastSeason ? 0 : 1) -
      w.careBurden * care;
    return {
      variantId: o.variantId,
      cropId: o.cropId,
      score: Math.round(100 * clamp01(score)),
      profit,
      riskAdjustedProfit,
      expectedLoss: o.risk.expectedLoss,
      suitability: o.suitability.value,
      reasons: [...new Set(reasons)].slice(0, 6),
      modelVersions: {
        suitability: o.suitability.modelVersion,
        yield: o.yieldQtlPerAcre.modelVersion,
        price: o.priceRsPerQtl.modelVersion,
        risk: o.risk.modelVersion,
        profit: BASELINE_VERSIONS.profit,
      },
    };
  });
  return ranked.sort(
    (a, b) =>
      b.score - a.score ||
      b.riskAdjustedProfit - a.riskAdjustedProfit ||
      a.variantId.localeCompare(b.variantId),
  );
}
