import type { DailyPoint, ForecastContext, MonthlyPoint, PriceForecast, PriceForecaster } from '@anvaddya/shared';

/**
 * UX 1.1 §9: price forecasts behind `PriceForecaster` (an ML model can replace them later through
 * the same interface). Placeholder statistics, never a promise: the UI always says so.
 *   seasonal-naive-trend@1  monthly: seasonal index × damped Theil–Sen trend, empirical band
 *   short-trend@1           daily: 7-day level, damped 30-day slope, σ·√h band ("Estimate")
 * Pure functions.
 */

export const FORECAST_PARAMS = {
  minDays: 3,
  minMonths: 12,
  seasonalMinMonthsPerYear: 8,
  seasonalMinYears: 2,
  trendMonths: 12,
  phiMonth: 0.8,
  maxTrendPct: 0.03,
  horizonMonths: 6,
  minResiduals: 24,
  fallbackBandPct: 0.12,
  flatPct: 0.02,
  yearMinMonths: 6,
  // short-trend@1
  shortWindow: 90,
  shortMinPoints: 20,
  shortSlopeDays: 30,
  phiDay: 0.95,
  horizonDays: 30,
} as const;

const sortNum = (xs: number[]) => [...xs].sort((a, b) => a - b);
/** Unrounded median (the mandi `median` rounds to whole rupees, wrong for ratios and slopes). */
export function fmedian(xs: number[]): number {
  const s = sortNum(xs);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** Theil–Sen slope: the median of all pairwise slopes. */
export function theilSen(xs: number[], ys: number[]): number {
  const slopes: number[] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) if (xs[j] !== xs[i]) slopes.push((ys[j]! - ys[i]!) / (xs[j]! - xs[i]!));
  return slopes.length ? fmedian(slopes)! : 0;
}

const monthIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const ymOf = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const lastDayOf = (ym: string) => {
  const i = monthIndex(ym) + 1;
  return new Date(Date.UTC(Math.floor(i / 12), i % 12, 0)).toISOString().slice(0, 10);
};

/**
 * Step 1: drop thin months, then clip outliers. Each month is compared with the median of a
 * centred window (up to ±6 months, shrinking at the ends); ratios further than 5 MADs (at least
 * 25%) from the usual ratio are clipped. A spike goes, a trend or a season stays (clipping the raw
 * prices to P5–P95 would flatten the latest months of a rising series).
 */
export function cleanSeries(series: MonthlyPoint[]): { i: number; p: number }[] {
  const kept = series.filter((s) => s.days >= FORECAST_PARAMS.minDays).sort((a, b) => a.month.localeCompare(b.month));
  const ps = kept.map((s) => s.median);
  const ratios = ps.map((p, i) => {
    const k = Math.min(6, i, ps.length - 1 - i);
    return p / fmedian(ps.slice(i - k, i + k + 1));
  });
  const mid = ratios.length ? fmedian(ratios) : 1;
  const mad = ratios.length ? fmedian(ratios.map((r) => Math.abs(r - mid))) : 0;
  const w = Math.max(5 * 1.4826 * mad, 0.25);
  return kept.map((s, i) => {
    const k = Math.min(6, i, ps.length - 1 - i);
    const base = fmedian(ps.slice(i - k, i + k + 1));
    const r = Math.min(mid + w, Math.max(mid - w, ratios[i]!));
    return { i: monthIndex(s.month), p: base * r };
  });
}

/**
 * Step 2: seasonal index per calendar month (mean 1), from each month's ratio to its centred
 * 12-month moving average (so a trend is not mistaken for a season). Needs ≥ 2 ratios for most
 * months (about 2 years), else all 1.
 */
export function seasonalIndex(clean: { i: number; p: number }[]): number[] {
  const byI = new Map(clean.map((c) => [c.i, c.p]));
  const ratios: number[][] = Array.from({ length: 12 }, () => []);
  const first = clean[0]?.i ?? 0;
  const lastI = clean.at(-1)?.i ?? 0;
  for (const c of clean) {
    // Only windows inside the series (a cut window biases the average at the ends).
    if (c.i - 6 < first || c.i + 6 > lastI) continue;
    // 2×12 centred moving average: months −6…+6, the ends at half weight; needs ≥ 9 of the 13.
    let sum = 0;
    let wsum = 0;
    let have = 0;
    for (let d = -6; d <= 6; d++) {
      const v = byI.get(c.i + d);
      if (v === undefined) continue;
      const w = Math.abs(d) === 6 ? 0.5 : 1;
      sum += v * w;
      wsum += w;
      have++;
    }
    if (have >= 9) ratios[c.i % 12]!.push(c.p / (sum / wsum));
  }
  const enough = ratios.filter((r) => r.length >= FORECAST_PARAMS.seasonalMinYears).length;
  if (enough < FORECAST_PARAMS.seasonalMinMonthsPerYear) return Array(12).fill(1) as number[];
  const raw = ratios.map((r) => (r.length ? fmedian(r) : 1));
  const mean = raw.reduce((a, b) => a + b, 0) / 12;
  return raw.map((x) => x / mean);
}

interface Core {
  level: number;
  trend: number;
  s: number[];
  lastI: number;
}

function core(clean: { i: number; p: number }[], s: number[]): Core {
  const de = clean.map((c) => ({ i: c.i, v: c.p / s[c.i % 12]! }));
  const last3 = de.slice(-3);
  const level = last3.reduce((a, b) => a + b.v, 0) / last3.length;
  const tail = de.slice(-FORECAST_PARAMS.trendMonths);
  const cap = FORECAST_PARAMS.maxTrendPct * level;
  const trend = Math.max(-cap, Math.min(cap, theilSen(tail.map((t) => t.i), tail.map((t) => t.v))));
  return { level, trend, s, lastI: clean.at(-1)!.i };
}

/** Step 5: mid for h months ahead. */
function midAt(c: Core, h: number): number {
  let damp = 0;
  for (let k = 1; k <= h; k++) damp += FORECAST_PARAMS.phiMonth ** k;
  return (c.level + c.trend * damp) * c.s[(c.lastI + h) % 12]!;
}

/** Step 6: P10/P90 multipliers per horizon from rolling-origin residuals (actual / forecast). */
export function bandMultipliers(clean: { i: number; p: number }[], s: number[], horizon: number): [number, number][] {
  const out: [number, number][] = [];
  const byI = new Map(clean.map((c) => [c.i, c.p]));
  const ratios: number[][] = Array.from({ length: horizon }, () => []);
  for (let o = FORECAST_PARAMS.minMonths; o < clean.length; o++) {
    const c = core(clean.slice(0, o), s);
    for (let h = 1; h <= horizon; h++) {
      const actual = byI.get(c.lastI + h);
      if (actual !== undefined) ratios[h - 1]!.push(actual / midAt(c, h));
    }
  }
  for (let h = 1; h <= horizon; h++) {
    const r = sortNum(ratios[h - 1]!);
    if (r.length >= FORECAST_PARAMS.minResiduals) out.push([Math.min(1, quantile(r, 0.1)), Math.max(1, quantile(r, 0.9))]);
    else {
      const w = FORECAST_PARAMS.fallbackBandPct * Math.sqrt(h);
      out.push([1 - w, 1 + w]);
    }
  }
  return out;
}

/** Years with at least 6 months of clean data ("based on 7 years"). */
export function yearsUsed(clean: { i: number }[]): number {
  const n = new Map<number, number>();
  for (const c of clean) n.set(Math.floor(c.i / 12), (n.get(Math.floor(c.i / 12)) ?? 0) + 1);
  return [...n.values()].filter((v) => v >= FORECAST_PARAMS.yearMinMonths).length;
}

/** Step 7: share of past years where month m+h was higher than month m. */
function upChances(clean: { i: number; p: number }[], lastI: number, horizon: number): Record<string, number> | undefined {
  const byI = new Map(clean.map((c) => [c.i, c.p]));
  const out: Record<string, number> = {};
  for (let h = 1; h <= horizon; h++) {
    let up = 0;
    let n = 0;
    for (let back = 12; lastI - back >= clean[0]!.i; back += 12) {
      const a = byI.get(lastI - back);
      const b = byI.get(lastI - back + h);
      if (a === undefined || b === undefined) continue;
      n++;
      if (b > a) up++;
    }
    if (n >= 3) out[ymOf(lastI + h)] = Math.round((up / n) * 100) / 100;
  }
  return Object.keys(out).length ? out : undefined;
}

const R = (x: number) => Math.max(0, Math.round(x));

export const seasonalNaiveTrend: PriceForecaster<MonthlyPoint> = {
  id: 'seasonal-naive-trend@1',
  granularity: 'month',
  forecast(series, ctx: ForecastContext): PriceForecast | null {
    const clean = cleanSeries(series);
    if (clean.length < FORECAST_PARAMS.minMonths) return null;
    const horizon = Math.min(ctx.horizon || FORECAST_PARAMS.horizonMonths, 12);
    const s = seasonalIndex(clean);
    const c = core(clean, s);
    const band = bandMultipliers(clean, s, horizon);
    const points = Array.from({ length: horizon }, (_, k) => {
      const mid = midAt(c, k + 1);
      return { period: ymOf(c.lastI + k + 1), mid: R(mid), p10: R(mid * band[k]![0]), p90: R(mid * band[k]![1]) };
    });
    const mids = points.map((p) => p.mid);
    const flat = Math.max(...mids) - Math.min(...mids) < FORECAST_PARAMS.flatPct * c.level;
    const best = points.reduce((a, b) => (b.mid > a.mid ? b : a));
    const last = clean.at(-1)!;
    const up = upChances(clean, c.lastI, horizon);
    return {
      method: this.id,
      granularity: 'month',
      basis: ctx.basis,
      commodity: ctx.commodity,
      districtLgd: ctx.districtLgd,
      ...(ctx.market ? { market: ctx.market } : {}),
      asOf: lastDayOf(ymOf(last.i)),
      lastPrice: R(series.find((x) => monthIndex(x.month) === last.i)?.median ?? last.p),
      points,
      bestPeriod: flat ? null : best.period,
      ...(up ? { upChance: up } : {}),
      yearsUsed: yearsUsed(clean),
    };
  },
};

const dayNum = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const isoOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);

export const shortTrend: PriceForecaster<DailyPoint> = {
  id: 'short-trend@1',
  granularity: 'day',
  forecast(series, ctx: ForecastContext): PriceForecast | null {
    const pts = [...series].sort((a, b) => a.date.localeCompare(b.date)).slice(-FORECAST_PARAMS.shortWindow);
    if (pts.length < FORECAST_PARAMS.shortMinPoints) return null;
    const xs = pts.map((p) => dayNum(p.date));
    const ys = pts.map((p) => p.modal);
    const level = ys.slice(-7).reduce((a, b) => a + b, 0) / Math.min(7, ys.length);
    const n = FORECAST_PARAMS.shortSlopeDays;
    const lastX = xs.at(-1)!;
    const tailIdx = xs.map((x, i) => i).filter((i) => xs[i]! > lastX - n);
    const slope = theilSen(tailIdx.map((i) => xs[i]!), tailIdx.map((i) => ys[i]!));
    // Residuals against the trailing 7-point moving average.
    const res: number[] = [];
    for (let i = 7; i < ys.length; i++) res.push(ys[i]! - ys.slice(i - 7, i).reduce((a, b) => a + b, 0) / 7);
    const mean = res.reduce((a, b) => a + b, 0) / (res.length || 1);
    const sd = Math.sqrt(res.reduce((a, b) => a + (b - mean) ** 2, 0) / (res.length || 1));
    const sorted = sortNum(ys);
    const lo = quantile(sorted, 0.05);
    const hi = quantile(sorted, 0.95);
    const z = 1.2816;
    let damp = 0;
    const points = Array.from({ length: FORECAST_PARAMS.horizonDays }, (_, k) => {
      const h = k + 1;
      damp += FORECAST_PARAMS.phiDay ** h;
      const mid = level + slope * damp;
      const w = z * sd * Math.sqrt(h);
      return { period: isoOf(lastX + h), mid: R(mid), p10: R(Math.max(lo, Math.min(mid, mid - w))), p90: R(Math.min(hi, Math.max(mid, mid + w))) };
    });
    const mids = points.map((p) => p.mid);
    const flat = Math.max(...mids) - Math.min(...mids) < FORECAST_PARAMS.flatPct * level;
    const best = points.reduce((a, b) => (b.mid > a.mid ? b : a));
    return {
      method: this.id,
      granularity: 'day',
      basis: ctx.basis,
      commodity: ctx.commodity,
      districtLgd: ctx.districtLgd,
      ...(ctx.market ? { market: ctx.market } : {}),
      asOf: pts.at(-1)!.date,
      lastPrice: R(ys.at(-1)!),
      points,
      bestPeriod: flat ? null : best.period,
      yearsUsed: 0,
    };
  },
};

export const FORECASTERS = { [seasonalNaiveTrend.id]: seasonalNaiveTrend, [shortTrend.id]: shortTrend } as const;
