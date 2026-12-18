import {
  BASELINE_VERSIONS,
  FARMER_REASONS,
  buildFeatures,
  missingCount,
  predictOr,
  type ModelFile,
  type Prediction,
  priceBaseline,
  rankOptions,
  riskBaseline,
  suitabilityBaseline,
  yieldBaseline,
  type CellFeatures,
  type Crop,
  type CropRegionVariant,
  type HistoryEntry,
  type Plot,
  type ProfitInput,
  type RankedCrop,
  type RiskCalendarEntry,
  type SeasonOutlook,
  type Threat,
  type WaterSource,
} from '@anvaddya/shared';

/**
 * Crop-mix recommendation engine (PRD §8; Engine 2.0, step B15). Pure: the same input always gives
 * the same output, so a stored recommendation can be explained later. Bump the version on any rule
 * change.
 *
 * Engine 2.0 keeps B5's candidates, hard drops (water, intolerable weather windows), risk % and mix,
 * and takes the score, yield, price and reasons from the ML interfaces (`packages/shared/src/ml`):
 * suitability, yield, price and risk baselines ranked by risk-adjusted profit (§6.5). Cell features,
 * district yield history and the season outlook are optional: without them the baselines use the
 * content figures, as B5 did. Trained models replace a baseline behind the same calls (M6).
 */
export const ENGINE_VERSION = 'rec-2.0.0';

type Level = 'low' | 'medium' | 'high';
const RANK: Record<Level, number> = { low: 0, medium: 1, high: 2 };

/**
 * PLACEHOLDER — founder to verify. Numbers the PRD does not give: how a tolerance level becomes a
 * fraction, how much water each source supplies, the score weights and penalties.
 */
export const ENGINE = {
  /** PRD §8.1: sowing window ± 15 days. */
  windowSlackDays: 15,
  /** Share of a threat's damage a crop shrugs off. */
  tolerance: { low: 0, medium: 0.5, high: 0.8 } satisfies Record<Level, number>,
  /** Water a source can supply; the best source on the plot counts. */
  waterCapacity: {
    canal: 'high',
    tubewell: 'high',
    borewell: 'high',
    pond: 'medium',
    rainfed: 'low',
  } satisfies Record<WaterSource, Level>,
  /** Score multiplier for a crop that had problems on this farm before (rotation is in the profit model). */
  failurePenalty: 0.25,
  /** Area used for profit when the plot has none (the ranking is per acre either way). */
  defaultAreaAcres: 1,
  /** A plot the farmer marked flood-prone floods at least this often in the district's flood window. */
  floodProneProbability: 0.8,
  /** Fit level from score. */
  fitHigh: 70,
  fitMedium: 45,
  /** Care level from crop duration in days. */
  careHighDays: 150,
  careMediumDays: 90,
  mixMax: 3,
};

/** Which crop trait protects against a threat. Threats without one count in risk % but never drop a crop. */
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
      // A crop that needs little water copes with a dry spell.
      return (['high', 'medium', 'low'] as const)[RANK[crop.waterNeed]]!;
    default:
      return null;
  }
}

// ---------- dates: month-day windows that may wrap the year end ----------
const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
/** Day of a 365-day year, 0-based, from 'MM-DD'. Feb 29 counts as Feb 28. */
export function dayOfYear(md: string): number {
  const [m, d] = md.split('-').map(Number) as [number, number];
  return CUM[m - 1]! + Math.min(d, m === 2 ? 28 : 31) - 1;
}
const mdOf = (iso: string) => iso.slice(5, 10);

/** Window occurrences as [start, end] day numbers around year 0 (end > start, wraps handled). */
function occurrences(w: { from: string; to: string }): [number, number][] {
  const a = dayOfYear(w.from);
  let b = dayOfYear(w.to);
  if (b < a) b += 365;
  return [-1, 0, 1].map((k) => [a + 365 * k, b + 365 * k]);
}

/** Is the target sowing day inside the sowing window, with slack? */
export function inSowingWindow(
  target: string,
  w: { from: string; to: string },
  slack = ENGINE.windowSlackDays,
): boolean {
  const t = dayOfYear(mdOf(target));
  return occurrences(w).some(([a, b]) => t >= a - slack && t <= b + slack);
}

/** Does the growing period (sowing day to harvest) overlap the window in any year? */
export function overlapsWindow(
  target: string,
  durationDays: number,
  w: { from: string; to: string },
): boolean {
  const s = dayOfYear(mdOf(target));
  const e = s + durationDays;
  return occurrences(w).some(([a, b]) => s <= b && e >= a);
}

// ---------- inputs ----------
export interface EngineInput {
  plot: Pick<Plot, 'agroRegionId' | 'districtId' | 'soilType' | 'waterSources'> & {
    floodProne?: boolean;
    areaAcres?: number;
  };
  /** ISO YYYY-MM-DD. */
  targetSowDate: string;
  history: Pick<HistoryEntry, 'cropId' | 'season' | 'year' | 'problems'>[];
  content: {
    crops: Crop[];
    variants: CropRegionVariant[];
    riskCalendar: RiskCalendarEntry[];
    /** Median mandi price per quintal by crop (bundle placeholders until B9). */
    medianRsPerQtl: Record<string, number>;
  };
  /** D1 `cell_features` of the plot's cell (M1), when loaded. */
  cell?: CellFeatures;
  /** D1 `district_crop_stats` rows of the plot's district with a content crop id. */
  districtYields?: { cropId: string; season: string; year: number; yieldTHa: number }[];
  /** Latest season outlook (D1 `outlook_history`), when recent. */
  outlook?: SeasonOutlook;
  /** The crop the farmer said they plan to grow: `alternatives` lists better ones. */
  named?: string;
  /** Active trained model files (M6; from KV). Missing or invalid → the baseline answers. */
  models?: Partial<Record<'suitability' | 'yield', unknown>>;
}

/** Per model: which version answered, how often, how often the baseline stood in, missing inputs. */
export type ModelUsage = Record<
  string,
  { modelVersion: string; predictions: number; baselineUsed: number; missingInputs: number }
>;

export interface EngineOutput {
  ranked: RankedCrop[];
  mix: { variantId: string; share: number }[];
  engineVersion: string;
  /** Model id → version used. */
  modelVersions: Record<string, string>;
  /** Up to 3 crops with a higher risk-adjusted profit than `named` (empty without one). */
  alternatives: RankedCrop[];
  /** Short-cycle crops that fit around the main one: empty until content marks them (C12c). */
  quick: RankedCrop[];
  /** For the D1 `ml_runs` counters (no personal data). */
  usage: ModelUsage;
}

const FARMER_REASON_SET: ReadonlySet<string> = new Set(FARMER_REASONS);
const MAX_REASONS = 6;

const round5 = (n: number) => Math.round(n / 5) * 5;
const SEASON_ORDER = { zaid: 0, kharif: 1, rabi: 2 } as const;

function lastSeasonCrop(history: EngineInput['history']): string | null {
  const latest = [...history].sort(
    (a, b) => b.year - a.year || SEASON_ORDER[b.season] - SEASON_ORDER[a.season],
  )[0];
  return latest?.cropId ?? null;
}

interface Scored {
  variant: CropRegionVariant;
  crop: Crop;
  score: number;
  riskPct: number;
  /** Threat with the biggest risk, for picking a mix with different risk profiles. */
  mainThreat: Threat | null;
  dropped: boolean;
  reasons: string[];
  returnPerAcre: number;
  riskAdjustedProfit: number;
}

const addMonths = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 7);

/** PRD §8 crop mix: candidates, drops, model scores, risk %, mix, reasons. */
export function recommend(input: EngineInput): EngineOutput {
  const { plot, targetSowDate, history, content } = input;
  const crops = new Map(content.crops.map((c) => [c.id, c]));
  const capacity = plot.waterSources.reduce<Level>(
    (best, s) => (RANK[ENGINE.waterCapacity[s]] > RANK[best] ? ENGINE.waterCapacity[s] : best),
    'low',
  );
  const irrigated = plot.waterSources.some((s) => s !== 'rainfed');
  const calendar = content.riskCalendar.filter((r) => r.districtId === plot.districtId);
  const windows = calendar.map((r) =>
    plot.floodProne && r.threat === 'flood'
      ? { ...r, annualProbability: Math.max(r.annualProbability, ENGINE.floodProneProbability) }
      : r,
  );
  const lastCrop = lastSeasonCrop(history);
  const failed = new Set(history.filter((h) => h.problems.length > 0).map((h) => h.cropId));
  const areaAcres = plot.areaAcres ?? ENGINE.defaultAreaAcres;

  // 1. Candidates: this agro-region, sowing window around the target date.
  const candidates = content.variants.filter(
    (v) =>
      v.agroRegionId === plot.agroRegionId &&
      crops.has(v.cropId) &&
      inSowingWindow(targetSowDate, v.sowingWindow),
  );

  const options: ProfitInput[] = [];
  const usage: ModelUsage = {};
  const scored: Scored[] = candidates.map((variant) => {
    const crop = crops.get(variant.cropId)!;
    const reasons: string[] = [];
    let dropped = false;

    // 2b. Risk windows during the growing period: a low-tolerance window drops the crop; risk % is
    // the biggest chance × (1 − tolerance), as in B5.
    let risk = 0;
    let mainThreat: Threat | null = null;
    for (const w of windows) {
      if (!overlapsWindow(targetSowDate, variant.durationDays, w.window)) continue;
      const tol = toleranceFor(crop, w.threat);
      if (tol === 'low') {
        dropped = true;
        reasons.push(`risk_${w.threat}`);
      }
      const r = w.annualProbability * (1 - (tol ? ENGINE.tolerance[tol] : 0));
      if (r > risk) {
        risk = r;
        mainThreat = w.threat;
      }
    }

    // 3. Models (§6.5): suitability → yield → price → risk.
    const hist = input.districtYields
      ?.filter(
        (y) => y.cropId === crop.id && (y.season === variant.season || y.season === 'whole_year'),
      )
      .map((y) => ({ year: y.year, yieldTHa: y.yieldTHa }));
    const districtHistory = hist?.length ? hist : undefined;
    const features = buildFeatures({
      crop,
      variant,
      plot,
      targetSowDate,
      cell: input.cell,
      districtHistory,
      outlook: input.outlook,
    });
    const missing = missingCount(features);

    // Hard rules always use the baseline's reasons; a trained model, when active, gives the value.
    const suitBase = suitabilityBaseline({ crop, variant, plot, targetSowDate, cell: input.cell });
    const suitability = track(
      usage,
      'suitability',
      missing,
      predictOr(
        input.models?.suitability,
        features,
        (o, m) => ({
          ...suitBase,
          value: unit(need(o.p)),
          range: undefined,
          confidence: 0.7,
          modelVersion: m.modelVersion,
        }),
        () => suitBase,
      ),
    );

    // 2a. Water: drop crops that need more than the plot's sources give, unless the cell's season
    // rain is enough for a rainfed crop (known only with cell features).
    if (RANK[crop.waterNeed] > RANK[capacity] && !suitBase.reasons.includes('rain_enough')) {
      dropped = true;
      if (!suitBase.reasons.includes('rain_short')) reasons.push('water_too_little');
    }
    const yieldBase = () =>
      yieldBaseline({
        variant,
        suitability: suitability.value,
        districtHistory,
        outlook: input.outlook,
        irrigated,
      });
    const yld = track(
      usage,
      'yield',
      missing,
      predictOr(input.models?.yield, features, quantilePrediction('yield_model'), yieldBase),
    );
    const price = priceBaseline({
      harvestMonth: addMonths(targetSowDate, variant.durationDays),
      medianRsPerQtl: content.medianRsPerQtl[crop.id],
    });
    const riskP = riskBaseline({
      crop,
      variant,
      targetSowDate,
      calendar,
      floodProne: plot.floodProne,
      outlook: input.outlook,
    });
    track(usage, 'price', missing, price);
    track(usage, 'risk', missing, riskP);
    options.push({
      variantId: variant.id,
      cropId: crop.id,
      suitability,
      yieldQtlPerAcre: yld,
      priceRsPerQtl: price,
      risk: riskP,
      costPerAcreRs: variant.costPerAcreRs,
      areaAcres,
      repeatsLastSeason: lastCrop === crop.id,
      durationDays: variant.durationDays,
    });

    if (!dropped) reasons.push('water_ok');
    reasons.push(...riskP.reasons, ...suitability.reasons);
    if (mainThreat && !reasons.includes(`risk_${mainThreat}`))
      reasons.unshift(`risk_${mainThreat}`);
    if (lastCrop === crop.id) reasons.push('rotation');
    if (failed.has(crop.id)) reasons.push('failed_before');

    return {
      variant,
      crop,
      score: 0,
      riskPct: Math.min(100, round5(risk * 100)),
      mainThreat,
      dropped,
      reasons,
      returnPerAcre: Math.max(0, Math.round(yld.value * price.value)),
      riskAdjustedProfit: 0,
    };
  });

  // 4. Score: the profit model's 0..100 score, lowered for crops that failed here before.
  const ranking = rankOptions(options);
  const byVariant = new Map(ranking.map((r) => [r.variantId, r]));
  for (const s of scored) {
    const r = byVariant.get(s.variant.id)!;
    s.riskAdjustedProfit = r.riskAdjustedProfit;
    if (r.reasons.includes('profit_high')) s.reasons.push('margin_high');
    if (r.reasons.includes('loss_likely')) s.reasons.push('loss_likely');
    if (s.dropped) continue;
    s.score = Math.round(r.score * failedPenalty(s, failed));
  }
  for (const s of scored) {
    // Unique, known to the app, the hard-drop reasons first, at most 6.
    s.reasons = [...new Set(s.reasons)].filter((k) => FARMER_REASON_SET.has(k));
    if (
      s.reasons.includes('risk_low') &&
      s.reasons.some((k) => k.startsWith('risk_') && k !== 'risk_low')
    )
      s.reasons = s.reasons.filter((k) => k !== 'risk_low');
    s.reasons = s.reasons.slice(0, MAX_REASONS);
  }

  const kept = scored
    .filter((s) => !s.dropped)
    .sort(
      (a, b) =>
        b.score - a.score || a.riskPct - b.riskPct || a.variant.id.localeCompare(b.variant.id),
    );

  // 5. Mix: top crop, then up to 2 more of other crops with a different main risk.
  const mix: Scored[] = [];
  for (const s of kept) {
    if (mix.length >= ENGINE.mixMax) break;
    if (mix.some((m) => m.crop.id === s.crop.id)) continue;
    if (mix.length && mix.some((m) => m.mainThreat === s.mainThreat && m.riskPct === s.riskPct))
      continue;
    mix.push(s);
  }
  // Fewer than 2 with different profiles: fill with the next best other crop.
  for (const s of kept) {
    if (mix.length >= 2) break;
    if (!mix.some((m) => m.crop.id === s.crop.id)) mix.push(s);
  }
  const total = mix.reduce((n, s) => n + Math.max(1, s.score), 0);
  const shares = mix.map((s) => Math.round((Math.max(1, s.score) / total) * 100) / 100);
  if (shares.length)
    shares[0] = Math.round((1 - shares.slice(1).reduce((a, b) => a + b, 0)) * 100) / 100;

  const level = (n: number, hi: number, mid: number): Level =>
    n >= hi ? 'high' : n >= mid ? 'medium' : 'low';
  const toRanked = (s: Scored): RankedCrop => ({
    variantId: s.variant.id,
    cropId: s.crop.id,
    score: s.score,
    fit: level(s.score, ENGINE.fitHigh, ENGINE.fitMedium),
    riskPct: s.riskPct,
    investmentPerAcre: s.variant.costPerAcreRs,
    returnPerAcre: s.returnPerAcre,
    careLevel: level(s.variant.durationDays, ENGINE.careHighDays, ENGINE.careMediumDays),
    verdict: s.dropped
      ? 'avoid'
      : s === mix[0]
        ? 'recommended'
        : mix.includes(s)
          ? 'good_add_on'
          : 'good_backup',
    reasons: s.reasons,
  });
  const ranked = [...kept, ...scored.filter((s) => s.dropped)].map(toRanked);

  // 6. Alternatives to the farmer's own choice: kept crops that earn more after risk.
  const namedBest = input.named
    ? kept
        .filter((s) => s.crop.id === input.named)
        .sort((a, b) => b.riskAdjustedProfit - a.riskAdjustedProfit)[0]
    : undefined;
  const alternatives = namedBest
    ? kept
        .filter(
          (s) => s.crop.id !== input.named && s.riskAdjustedProfit > namedBest.riskAdjustedProfit,
        )
        .sort((a, b) => b.riskAdjustedProfit - a.riskAdjustedProfit)
        .filter((s, i, all) => all.findIndex((t) => t.crop.id === s.crop.id) === i)
        .slice(0, 3)
        .map(toRanked)
    : [];

  return {
    ranked,
    mix: mix.map((s, i) => ({ variantId: s.variant.id, share: shares[i]! })),
    engineVersion: ENGINE_VERSION,
    modelVersions: Object.fromEntries(
      Object.entries({ ...BASELINE_VERSIONS, ...(ranking[0]?.modelVersions ?? {}) }).map(
        ([k, v]) => [k, usage[k]?.modelVersion ?? v],
      ),
    ),
    usage: Object.values(usage).length
      ? {
          ...usage,
          profit: {
            modelVersion: BASELINE_VERSIONS.profit,
            predictions: 1,
            baselineUsed: 0,
            missingInputs: 0,
          },
        }
      : {},
    alternatives,
    quick: [],
  };
}

function track<P extends Prediction>(usage: ModelUsage, model: string, missing: number, p: P): P {
  const u = (usage[model] ??= {
    modelVersion: p.modelVersion,
    predictions: 0,
    baselineUsed: 0,
    missingInputs: 0,
  });
  u.modelVersion = p.modelVersion;
  u.predictions++;
  if (p.baselineUsed) u.baselineUsed++;
  u.missingInputs += missing;
  return p;
}

/** A required model output: missing → throw, so `predictOr` falls back to the baseline. */
const need = (v: number | undefined) => {
  if (v === undefined || !Number.isFinite(v)) throw new Error('model output missing');
  return v;
};
const unit = (v: number) => Math.min(1, Math.max(0, v));

/** p10/p50/p90 outputs (any order, clipped at 0) as a Prediction. */
const quantilePrediction =
  (reason: string) =>
  (o: Record<string, number>, m: ModelFile): Prediction => {
    const [p10, p50, p90] = [need(o.p10), need(o.p50), need(o.p90)]
      .map((v) => Math.max(0, v))
      .sort((a, b) => a - b) as [number, number, number];
    return {
      value: p50,
      range: { p10, p50, p90 },
      confidence: 0.7,
      reasons: [reason],
      modelVersion: m.modelVersion,
    };
  };

const failedPenalty = (s: Scored, failed: Set<string>) =>
  failed.has(s.crop.id) ? 1 - ENGINE.failurePenalty : 1;
