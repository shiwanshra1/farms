import type { InputHist } from './types';

/**
 * M8 drift (§6.8 stage 10): are the inputs the Worker sees this week like the ones the model was
 * trained on? Each trained model file carries a histogram per feature (`inputHist`); the Worker
 * bins live inputs with the same edges into its `ml_runs` row, and the weekly check compares the
 * two with the population stability index (PSI). Pure functions, no personal data.
 */

/** PLACEHOLDER — founder to verify: the usual PSI rule of thumb (0.1 watch, 0.25 act) and a minimum sample. */
export const DRIFT = { psiFlag: 0.25, minRows: 50, top: 5 };

/** Live counts per feature, same bins as the reference (`counts` only; edges come from the model). */
export type LiveHist = Record<string, number[]>;

/** Bin of a value: below the first edge 0, between edges i (edges[i-1] ≤ v < edges[i]), last + 1 for missing. */
export function binIndex(edges: readonly number[], v: number | null | undefined): number {
  if (v === null || v === undefined || !Number.isFinite(v)) return edges.length + 1;
  let lo = 0;
  let hi = edges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (v < edges[mid]!) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Bins feature rows (name → value) with a model's reference edges. Features without a reference are skipped. */
export function histOf(
  rows: readonly Record<string, number | null | undefined>[],
  ref: Record<string, InputHist>,
): LiveHist {
  const out: LiveHist = {};
  for (const [feature, h] of Object.entries(ref)) {
    const counts = new Array<number>(h.edges.length + 2).fill(0);
    for (const r of rows) counts[binIndex(h.edges, r[feature])]!++;
    out[feature] = counts;
  }
  return out;
}

/** Adds two live histograms; a feature whose bin count differs (new edges) keeps `b`. */
export function mergeHist(a: LiveHist | null | undefined, b: LiveHist): LiveHist {
  const out: LiveHist = { ...(a ?? {}) };
  for (const [f, counts] of Object.entries(b)) {
    const prev = out[f];
    out[f] =
      prev && prev.length === counts.length ? prev.map((n, i) => n + counts[i]!) : [...counts];
  }
  return out;
}

/** Population stability index of two count vectors (bins with no data get a small floor). */
export function psi(expected: readonly number[], actual: readonly number[]): number {
  const e = expected.reduce((s, n) => s + n, 0);
  const a = actual.reduce((s, n) => s + n, 0);
  if (!e || !a || expected.length !== actual.length) return 0;
  const floor = 1e-4;
  let sum = 0;
  for (let i = 0; i < expected.length; i++) {
    const pe = Math.max(floor, expected[i]! / e);
    const pa = Math.max(floor, actual[i]! / a);
    sum += (pa - pe) * Math.log(pa / pe);
  }
  return Math.round(sum * 1000) / 1000;
}

export interface DriftReport {
  /** Rows (predictions) in the live window. */
  rows: number;
  /** True when there are enough rows and some feature's PSI is at or above the flag. */
  flagged: boolean;
  /** The most shifted features, worst first. */
  top: { feature: string; psi: number }[];
}

/** Compares a week of live inputs with a model's training reference. */
export function driftReport(
  ref: Record<string, InputHist>,
  live: LiveHist,
  opts = DRIFT,
): DriftReport {
  const scores = Object.entries(ref)
    .filter(([f]) => live[f])
    .map(([feature, h]) => ({ feature, psi: psi(h.counts, live[feature]!) }))
    .sort((x, y) => y.psi - x.psi || x.feature.localeCompare(y.feature));
  const rows = Math.max(0, ...Object.values(live).map((c) => c.reduce((s, n) => s + n, 0)));
  return {
    rows,
    flagged: rows >= opts.minRows && scores.some((s) => s.psi >= opts.psiFlag),
    top: scores.slice(0, opts.top),
  };
}

// ---------------------------------------------------------------- outcomes (realised vs predicted)

export interface OutcomePair {
  /** Predicted range (same unit as `actual`). */
  p10: number;
  p50: number;
  p90: number;
  actual: number;
}

/** Share of actual values inside the predicted P10–P90 range (target ≈ 0.8) and the mean absolute error to P50. */
export function outcomeStats(pairs: readonly OutcomePair[]): {
  n: number;
  inside: number;
  absErr: number;
} {
  let inside = 0;
  let absErr = 0;
  for (const p of pairs) {
    if (p.actual >= p.p10 && p.actual <= p.p90) inside++;
    absErr += Math.abs(p.actual - p.p50);
  }
  return { n: pairs.length, inside, absErr: Math.round(absErr * 100) / 100 };
}
