import type {
  ComboPattern,
  CompatibilityPair,
  Crop,
  CropRegionVariant,
  LivestockUnit,
  RiskCalendarEntry,
  Threat,
  WaterSource,
  RotationRule,
} from '../content';
import type { Combo } from '../models';
import { COMBO, comboCandidates, searchCombos } from '../ml/combo';
import { NEXT, rotationBonuses } from '../ml/next';
import type { HistoryEntry, Plot, RankedCrop } from '../models';
import { type EngineSnapshot, type ModelOutputs } from './snapshot';
import {
  BASELINE_VERSIONS,
  FARMER_REASONS,
  buildFeatures,
  dayOfYear,
  missingCount,
  overlapsWindow,
  predictOr,
  priceBaseline,
  rankOptions,
  riskBaseline,
  suitabilityBaseline,
  yieldBaseline,
  type CellFeatures,
  type FeatureRow,
  type ModelFile,
  type Prediction,
  type ProfitInput,
  type SeasonOutlook,
} from '../ml';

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
// `dayOfYear` and `overlapsWindow` come from ml/baselines (same rules).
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
    /** Phase 2 combo content (C12c); without it the combos list stays empty. */
    compatibility?: CompatibilityPair[];
    combos?: ComboPattern[];
    livestock?: LivestockUnit[];
    /** M-NEXT rotation rules (§8.4); without them no rotation bonus is added. */
    rotations?: RotationRule[];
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
  /**
   * M7: raw outputs a trained model gave for each variant when the plan was made. They win over
   * `models`, so the phone replays a server-only model exactly, without the file.
   */
  fixedOutputs?: ModelOutputs;
  /** M7: the farmer's own cost per acre by variant id (₹), instead of the content figure. */
  costPerAcreRs?: Record<string, number>;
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
  /** Short-cycle crops (content `shortCycle`) with the days they occupy from the sowing date. */
  quick: (RankedCrop & { fitsFrom: string; fitsTo: string })[];
  /** M-COMBO (§7.4): 3–6 combos of crops that grow well together, best first. */
  combos: Combo[];
  /** For the D1 `ml_runs` counters (no personal data). */
  usage: ModelUsage;
  /** Raw outputs of the trained models that answered (empty when only baselines did). */
  outputs: ModelOutputs;
  /** Profit per acre, low / likely / high (₹), by variant id: for mix totals on the phone. */
  profitPerAcre: Record<string, { p10: number; p50: number; p90: number }>;
  /** M8: predicted yield (qtl/acre) and price (₹/qtl) ranges by variant id, to compare with harvests. */
  predicted: Record<string, PredictedRange>;
  /** M8: the model inputs by variant id, for the drift histograms (non-personal numbers). */
  featureRows: Record<string, FeatureRow>;
}

/** Low / likely / high, as stored with a plan. */
export type Range3 = { p10: number; p50: number; p90: number };
export type PredictedRange = { yield: Range3; price: Range3 };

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
  costPerAcre: number;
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
  const outputs: ModelOutputs = {};
  const profitPerAcre: EngineOutput['profitPerAcre'] = {};
  const predicted: EngineOutput['predicted'] = {};
  const featureRows: EngineOutput['featureRows'] = {};
  /** A trained model's answer for one variant: the recorded output if given, else the model file. */
  const answer = (
    model: 'suitability' | 'yield',
    variantId: string,
    features: Parameters<typeof predictOr>[1],
    toPrediction: (o: Record<string, number>, m: ModelFile) => Prediction,
    baseline: () => Prediction,
  ): Prediction => {
    const keep = (o: Record<string, number>, m: ModelFile): Prediction => {
      const p = toPrediction(o, m);
      (outputs[model] ??= { modelVersion: m.modelVersion, byVariant: {} }).byVariant[variantId] = o;
      return p;
    };
    const fixed = input.fixedOutputs?.[model];
    const o = fixed?.byVariant[variantId];
    if (fixed && o) {
      try {
        return keep(o, { modelVersion: fixed.modelVersion } as ModelFile);
      } catch {
        return { ...baseline(), baselineUsed: true };
      }
    }
    return predictOr(input.models?.[model], features, keep, baseline);
  };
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
    featureRows[variant.id] = features;

    // Hard rules always use the baseline's reasons; a trained model, when active, gives the value.
    const suitBase = suitabilityBaseline({ crop, variant, plot, targetSowDate, cell: input.cell });
    const suitability = track(
      usage,
      'suitability',
      missing,
      answer(
        'suitability',
        variant.id,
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
      answer('yield', variant.id, features, quantilePrediction('yield_model'), yieldBase),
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
    const costPerAcre = input.costPerAcreRs?.[variant.id] ?? variant.costPerAcreRs;
    const yr = yld.range ?? { p10: yld.value, p50: yld.value, p90: yld.value };
    const pr = price.range ?? { p10: price.value, p50: price.value, p90: price.value };
    const r2 = (n: number) => Math.round(n * 100) / 100;
    predicted[variant.id] = {
      yield: { p10: r2(yr.p10), p50: r2(yr.p50), p90: r2(yr.p90) },
      price: { p10: Math.round(pr.p10), p50: Math.round(pr.p50), p90: Math.round(pr.p90) },
    };
    profitPerAcre[variant.id] = {
      p10: Math.round(yr.p10 * pr.p10 - costPerAcre),
      p50: Math.round(yr.p50 * pr.p50 - costPerAcre),
      p90: Math.round(yr.p90 * pr.p90 - costPerAcre),
    };
    track(usage, 'price', missing, price);
    track(usage, 'risk', missing, riskP);
    options.push({
      variantId: variant.id,
      cropId: crop.id,
      suitability,
      yieldQtlPerAcre: yld,
      priceRsPerQtl: price,
      risk: riskP,
      costPerAcreRs: costPerAcre,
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
      costPerAcre,
    };
  });

  // 4. Score: the profit model's 0..100 score, lowered for crops that failed here before.
  const ranking = rankOptions(options);
  const rotation = rotationBonuses(lastCrop, content.crops, content.rotations);
  const byVariant = new Map(ranking.map((r) => [r.variantId, r]));
  for (const s of scored) {
    const r = byVariant.get(s.variant.id)!;
    s.riskAdjustedProfit = r.riskAdjustedProfit;
    if (r.reasons.includes('profit_high')) s.reasons.push('margin_high');
    if (r.reasons.includes('loss_likely')) s.reasons.push('loss_likely');
    if (s.dropped) continue;
    s.score = Math.round(r.score * failedPenalty(s, failed));
    // M-NEXT: + w5·rotationBonus from the founder's rotation rules after last season's crop.
    const rot = rotation.get(s.crop.id);
    if (rot && rot.bonus !== 0) {
      s.score = Math.max(0, Math.min(100, Math.round(s.score + NEXT.rotationPoints * rot.bonus)));
      s.reasons.push(rot.bonus > 0 ? 'rotation_good' : 'rotation_avoid');
    }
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
    investmentPerAcre: s.costPerAcre,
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
    riskAdjustedProfit: Math.round(s.riskAdjustedProfit),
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

  // 7. Quick crops (§7.3): kept short-cycle crops, with the days they take from the sowing date.
  const quick = kept
    .filter((s) => s.crop.shortCycle)
    .filter((s, i, all) => all.findIndex((t) => t.crop.id === s.crop.id) === i)
    .slice(0, 6)
    .map((s) => ({
      ...toRanked(s),
      fitsFrom: targetSowDate,
      fitsTo: new Date(
        Date.parse(`${targetSowDate}T00:00:00Z`) + s.variant.durationDays * 86_400_000,
      )
        .toISOString()
        .slice(0, 10),
    }));

  // 8. Combos (§7.4): M-COMBO over the kept crops, when the content has the compatibility table.
  const keptRanked = kept.map(toRanked);
  const combos: Combo[] = content.compatibility
    ? toCombos(
        searchCombos({
          candidates: comboCandidates(
            keptRanked,
            content.crops,
            Object.fromEntries(kept.map((s) => [s.variant.id, s.variant.durationDays])),
          ),
          compatibility: content.compatibility,
          plotAcres: areaAcres,
          waterSource: bestComboWater(plot.waterSources),
          livestock: content.livestock,
        }),
        keptRanked,
        content.combos ?? [],
        areaAcres,
        profitPerAcre,
      )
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
    quick,
    combos,
    outputs,
    profitPerAcre,
    predicted,
    featureRows,
  };
}

// ---------- M-COMBO → stored combos ----------

/** The source that gives the most water decides what a combo may use. */
function bestComboWater(sources: WaterSource[]): string {
  return (
    [...sources].sort((a, b) => (COMBO.waterCapacity[b] ?? 0) - (COMBO.waterCapacity[a] ?? 0))[0] ??
    'rainfed'
  );
}

/** M-COMBO results in the stored `combo` shape: pattern from a content combo with the same crops. */
function toCombos(
  found: ReturnType<typeof searchCombos>,
  ranked: RankedCrop[],
  patterns: ComboPattern[],
  acres: number,
  profit: Record<string, { p10: number; p50: number; p90: number }>,
): Combo[] {
  return found.map((c) => {
    const ids = c.parts
      .map((p) => p.cropId)
      .sort()
      .join('|');
    const named = patterns.find(
      (p) =>
        p.crops
          .map((x) => x.cropId)
          .sort()
          .join('|') === ids,
    );
    const pattern = named?.layout ?? 'rows';
    const sum = (f: (p: (typeof c.parts)[number]) => number) =>
      Math.round(c.parts.reduce((a, p) => a + f(p), 0));
    const inv = (p: (typeof c.parts)[number]) =>
      p.share * acres * (ranked.find((r) => r.variantId === p.variantId)?.investmentPerAcre ?? 0);
    const reasons = [
      ...(c.label.length > 1 ? ['combo_diverse'] : []),
      ...(named ? ['combo_known'] : []),
      ...(c.livestock.length ? ['combo_livestock'] : []),
    ];
    return {
      id: c.parts
        .map((p) => p.cropId)
        .join('+')
        .slice(0, 40),
      label: c.label.map((l) => l.n).join(' + '),
      items: c.parts.map((p) => ({ variantId: p.variantId, share: p.share, pattern })),
      ...(c.livestock.length ? { livestock: c.livestock.slice(0, 2) } : {}),
      totals: {
        investmentRs: sum(inv),
        profitRs: {
          low: sum((p) => p.share * acres * (profit[p.variantId]?.p10 ?? 0)),
          high: sum((p) => p.share * acres * (profit[p.variantId]?.p90 ?? 0)),
        },
        riskPct: Math.min(100, c.riskPct),
      },
      reasons,
    };
  });
}

// ---------- M7: the same plan on the phone ----------

/** The snapshot to store with a plan: district yields only for the crops that were candidates. */
export function engineSnapshotOf(input: EngineInput, output: EngineOutput): EngineSnapshot {
  const crops = new Set(output.ranked.map((r) => r.cropId));
  const snap: EngineSnapshot = {
    plot: {
      agroRegionId: input.plot.agroRegionId,
      districtId: input.plot.districtId,
      soilType: input.plot.soilType,
      waterSources: input.plot.waterSources,
      floodProne: input.plot.floodProne,
      areaAcres: input.plot.areaAcres,
    },
    targetSowDate: input.targetSowDate,
    history: input.history.map((h) => ({
      cropId: h.cropId,
      season: h.season,
      year: h.year,
      problems: h.problems,
    })),
    cell: input.cell,
    districtYields: input.districtYields?.filter((y) => crops.has(y.cropId)),
    outlook: input.outlook,
    named: input.named,
    outputs: Object.keys(output.outputs).length ? output.outputs : undefined,
  };
  // Firestore and JSON drop undefined; do it here so the stored and the in-memory copy are equal.
  return JSON.parse(JSON.stringify(snap)) as EngineSnapshot;
}

/** The engine input for a stored snapshot, with the phone's cached content and its own changes. */
export function engineInputFromSnapshot(
  snap: EngineSnapshot,
  content: EngineInput['content'],
  changes: { costPerAcreRs?: Record<string, number>; models?: EngineInput['models'] } = {},
): EngineInput {
  return {
    plot: snap.plot,
    targetSowDate: snap.targetSowDate,
    history: snap.history,
    content,
    ...(snap.cell ? { cell: snap.cell } : {}),
    ...(snap.districtYields ? { districtYields: snap.districtYields } : {}),
    ...(snap.outlook ? { outlook: snap.outlook } : {}),
    ...(snap.named ? { named: snap.named } : {}),
    ...(snap.outputs ? { fixedOutputs: snap.outputs } : {}),
    ...(changes.models ? { models: changes.models } : {}),
    ...(changes.costPerAcreRs ? { costPerAcreRs: changes.costPerAcreRs } : {}),
  };
}

/** Totals of a chosen split (acres per variant): investment, profit range, area-weighted risk. */
export function mixTotals(
  out: Pick<EngineOutput, 'ranked' | 'profitPerAcre'>,
  areas: { variantId: string; areaAcres: number }[],
): {
  investmentRs: number;
  profitRs: { low: number; likely: number; high: number };
  riskPct: number;
} {
  let investmentRs = 0;
  const profitRs = { low: 0, likely: 0, high: 0 };
  let risk = 0;
  let acres = 0;
  for (const a of areas) {
    const r = out.ranked.find((x) => x.variantId === a.variantId);
    const p = out.profitPerAcre[a.variantId];
    if (!r || !p) continue;
    investmentRs += r.investmentPerAcre * a.areaAcres;
    profitRs.low += p.p10 * a.areaAcres;
    profitRs.likely += p.p50 * a.areaAcres;
    profitRs.high += p.p90 * a.areaAcres;
    risk += r.riskPct * a.areaAcres;
    acres += a.areaAcres;
  }
  return {
    investmentRs: Math.round(investmentRs),
    profitRs: {
      low: Math.round(profitRs.low),
      likely: Math.round(profitRs.likely),
      high: Math.round(profitRs.high),
    },
    riskPct: acres ? Math.round(risk / acres) : 0,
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
