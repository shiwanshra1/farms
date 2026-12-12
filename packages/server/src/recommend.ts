import type {
  Crop,
  CropRegionVariant,
  HistoryEntry,
  Plot,
  RankedCrop,
  RiskCalendarEntry,
  Threat,
  WaterSource,
} from '@anvaddya/shared';

/**
 * Crop-mix recommendation engine (PRD §8, step B5). Pure: the same input always gives the same
 * output, so a stored recommendation can be explained later. Bump the version on any rule change.
 */
export const ENGINE_VERSION = 'rec-1.0.0';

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
  waterCapacity: { canal: 'high', tubewell: 'high', borewell: 'high', pond: 'medium', rainfed: 'low' } satisfies Record<
    WaterSource,
    Level
  >,
  /** Score weights (sum 1). */
  weights: { soil: 0.2, water: 0.15, risk: 0.3, margin: 0.25, history: 0.1 },
  /** Soil fit when the plot's soil is unknown, or not in the crop's list. */
  soilUnknown: 0.5,
  soilOther: 0.2,
  /** History score for repeating last season's crop, and for a crop that failed before. */
  rotationPenalty: 0.5,
  failurePenalty: 0.5,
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
export function inSowingWindow(target: string, w: { from: string; to: string }, slack = ENGINE.windowSlackDays): boolean {
  const t = dayOfYear(mdOf(target));
  return occurrences(w).some(([a, b]) => t >= a - slack && t <= b + slack);
}

/** Does the growing period (sowing day to harvest) overlap the window in any year? */
export function overlapsWindow(target: string, durationDays: number, w: { from: string; to: string }): boolean {
  const s = dayOfYear(mdOf(target));
  const e = s + durationDays;
  return occurrences(w).some(([a, b]) => s <= b && e >= a);
}

// ---------- inputs ----------
export interface EngineInput {
  plot: Pick<Plot, 'agroRegionId' | 'districtId' | 'soilType' | 'waterSources'> & { floodProne?: boolean };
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
}

export interface EngineOutput {
  ranked: RankedCrop[];
  mix: { variantId: string; share: number }[];
  engineVersion: string;
}

const round5 = (n: number) => Math.round(n / 5) * 5;
const SEASON_ORDER = { zaid: 0, kharif: 1, rabi: 2 } as const;

function lastSeasonCrop(history: EngineInput['history']): string | null {
  const latest = [...history].sort((a, b) => b.year - a.year || SEASON_ORDER[b.season] - SEASON_ORDER[a.season])[0];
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
  margin: number;
  returnPerAcre: number;
  /** Score parts, 0..1 (risk is the risk fraction, lower is better). */
  parts: { soil: number; history: number; risk: number };
}

/** PRD §8 crop mix: candidates, drops, score, risk %, mix, reasons. */
export function recommend(input: EngineInput): EngineOutput {
  const { plot, targetSowDate, history, content } = input;
  const crops = new Map(content.crops.map((c) => [c.id, c]));
  const capacity = plot.waterSources.reduce<Level>(
    (best, s) => (RANK[ENGINE.waterCapacity[s]] > RANK[best] ? ENGINE.waterCapacity[s] : best),
    'low',
  );
  const windows = content.riskCalendar
    .filter((r) => r.districtId === plot.districtId)
    .map((r) =>
      plot.floodProne && r.threat === 'flood'
        ? { ...r, annualProbability: Math.max(r.annualProbability, ENGINE.floodProneProbability) }
        : r,
    );
  const lastCrop = lastSeasonCrop(history);
  const failed = new Set(history.filter((h) => h.problems.length > 0).map((h) => h.cropId));

  // 1. Candidates: this agro-region, sowing window around the target date.
  const candidates = content.variants.filter(
    (v) => v.agroRegionId === plot.agroRegionId && crops.has(v.cropId) && inSowingWindow(targetSowDate, v.sowingWindow),
  );

  const scored: Scored[] = candidates.map((variant) => {
    const crop = crops.get(variant.cropId)!;
    const reasons: string[] = [];
    let dropped = false;

    // 2a. Water: drop crops that need more than the plot's sources give.
    if (RANK[crop.waterNeed] > RANK[capacity]) {
      dropped = true;
      reasons.push('water_too_little');
    } else reasons.push('water_ok');

    // 2b + 4. Risk windows during the growing period.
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
    if (mainThreat && !reasons.includes(`risk_${mainThreat}`)) reasons.push(`risk_${mainThreat}`);
    if (!mainThreat) reasons.push('risk_low');

    // 3. Score parts, each 0..1.
    const soil =
      plot.soilType === 'unknown'
        ? ENGINE.soilUnknown
        : crop.soils.includes(plot.soilType)
          ? 1
          : ENGINE.soilOther;
    reasons.push(soil === 1 ? 'soil_good' : soil === ENGINE.soilUnknown ? 'soil_unknown' : 'soil_poor');
    let hist = 1;
    if (lastCrop === crop.id) {
      hist *= 1 - ENGINE.rotationPenalty;
      reasons.push('rotation');
    }
    if (failed.has(crop.id)) {
      hist *= 1 - ENGINE.failurePenalty;
      reasons.push('failed_before');
    }
    const price = content.medianRsPerQtl[crop.id] ?? 0;
    const returnPerAcre = Math.round(variant.typicalYieldQtlPerAcre * price);
    const margin = returnPerAcre - variant.costPerAcreRs;

    return {
      variant,
      crop,
      score: 0,
      riskPct: Math.min(100, round5(risk * 100)),
      mainThreat,
      dropped,
      reasons,
      margin,
      returnPerAcre,
      parts: { soil, history: hist, risk },
    };
  });

  const bestMargin = Math.max(1, ...scored.map((s) => s.margin));
  const w = ENGINE.weights;
  for (const s of scored) {
    if (s.dropped) continue;
    const marginFit = Math.max(0, s.margin) / bestMargin;
    if (marginFit >= 0.75) s.reasons.push('margin_high');
    s.score = Math.round(100 * (w.soil * s.parts.soil + w.water * 1 + w.risk * (1 - s.parts.risk) + w.margin * marginFit + w.history * s.parts.history));
  }

  const kept = scored.filter((s) => !s.dropped).sort((a, b) => b.score - a.score || a.riskPct - b.riskPct);

  // 5. Mix: top crop, then up to 2 more of other crops with a different main risk.
  const mix: Scored[] = [];
  for (const s of kept) {
    if (mix.length >= ENGINE.mixMax) break;
    if (mix.some((m) => m.crop.id === s.crop.id)) continue;
    if (mix.length && mix.some((m) => m.mainThreat === s.mainThreat && m.riskPct === s.riskPct)) continue;
    mix.push(s);
  }
  // Fewer than 2 with different profiles: fill with the next best other crop.
  for (const s of kept) {
    if (mix.length >= 2) break;
    if (!mix.some((m) => m.crop.id === s.crop.id)) mix.push(s);
  }
  const total = mix.reduce((n, s) => n + Math.max(1, s.score), 0);
  const shares = mix.map((s) => Math.round((Math.max(1, s.score) / total) * 100) / 100);
  if (shares.length) shares[0] = Math.round((1 - shares.slice(1).reduce((a, b) => a + b, 0)) * 100) / 100;

  const level = (n: number, hi: number, mid: number): Level => (n >= hi ? 'high' : n >= mid ? 'medium' : 'low');
  const ranked: RankedCrop[] = [...kept, ...scored.filter((s) => s.dropped)].map((s) => ({
    variantId: s.variant.id,
    cropId: s.crop.id,
    score: s.score,
    fit: level(s.score, ENGINE.fitHigh, ENGINE.fitMedium),
    riskPct: s.riskPct,
    investmentPerAcre: s.variant.costPerAcreRs,
    returnPerAcre: s.returnPerAcre,
    careLevel: level(s.variant.durationDays, ENGINE.careHighDays, ENGINE.careMediumDays),
    verdict: s.dropped ? 'avoid' : s === mix[0] ? 'recommended' : mix.includes(s) ? 'good_add_on' : 'good_backup',
    reasons: s.reasons,
  }));

  return { ranked, mix: mix.map((s, i) => ({ variantId: s.variant.id, share: shares[i]! })), engineVersion: ENGINE_VERSION };
}
