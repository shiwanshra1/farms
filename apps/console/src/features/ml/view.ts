import type { AdminMlRes, MlRegistryEntry } from '@anvaddya/shared';

/**
 * K1 view model (pure, tested): one card per model the Worker can serve trained, with its baseline,
 * what is live, and each uploaded version's backtest against the baseline.
 */
export type Verdict = 'beats' | 'not_better' | 'unknown';

/**
 * The same gate as the training script (ml/train/yield_model.py): lower MAE overall and in most
 * states, and P10–P90 coverage no more than 2 points below the baseline's.
 */
export function verdict(m: Record<string, number>): Verdict {
  const {
    mae_qtl_acre: mae,
    baseline_mae_qtl_acre: bMae,
    coverage_p10_p90: cov,
    baseline_coverage_p10_p90: bCov,
    states_won: won,
    states,
  } = m;
  if ([mae, bMae, cov, bCov].some((v) => v === undefined)) return 'unknown';
  const mostStates = won === undefined || states === undefined || won > states / 2;
  return mae! < bMae! && mostStates && cov! >= bCov! - 0.02 ? 'beats' : 'not_better';
}

export interface VersionRow {
  entry: MlRegistryEntry;
  live: boolean;
  verdict: Verdict;
}
export interface ModelCard {
  model: string;
  baseline: string;
  /** Live trained version, or null when the baseline answers. */
  active: string | null;
  versions: VersionRow[];
}

export function modelCards(res: AdminMlRes): ModelCard[] {
  return res.served.map((model) => {
    const active = res.active[model] ?? null;
    return {
      model,
      baseline: res.baselines[model] ?? '—',
      active,
      versions: res.registry
        .filter((e) => e.model === model)
        .sort((a, b) => b.trainedAt.localeCompare(a.trainedAt))
        .map((entry) => ({
          entry,
          live: entry.modelVersion === active,
          verdict: verdict(entry.metrics),
        })),
    };
  });
}

/** Usage over the last 7 days per model and version (ml_runs). */
export function usageTotals(res: AdminMlRes): {
  model: string;
  modelVersion: string;
  predictions: number;
  baselineUsed: number;
  missingPerPrediction: number;
}[] {
  const by = new Map<
    string,
    {
      model: string;
      modelVersion: string;
      predictions: number;
      baselineUsed: number;
      missing: number;
    }
  >();
  for (const u of res.usage) {
    const k = `${u.model}|${u.modelVersion}`;
    const t = by.get(k) ?? {
      model: u.model,
      modelVersion: u.modelVersion,
      predictions: 0,
      baselineUsed: 0,
      missing: 0,
    };
    t.predictions += u.predictions;
    t.baselineUsed += u.baselineUsed;
    t.missing += u.missingInputs;
    by.set(k, t);
  }
  return [...by.values()]
    .sort((a, b) => a.model.localeCompare(b.model) || a.modelVersion.localeCompare(b.modelVersion))
    .map(({ missing, ...t }) => ({
      ...t,
      missingPerPrediction: t.predictions ? Math.round((missing / t.predictions) * 10) / 10 : 0,
    }));
}

/** Short metric lines for a version: what the founder compares before approving. */
export function metricPairs(
  m: Record<string, number>,
): { key: 'mae' | 'coverage' | 'states' | 'testYear'; model: string; baseline?: string }[] {
  const out: ReturnType<typeof metricPairs> = [];
  if (m.mae_qtl_acre !== undefined)
    out.push({
      key: 'mae',
      model: m.mae_qtl_acre.toFixed(2),
      baseline: m.baseline_mae_qtl_acre?.toFixed(2),
    });
  if (m.coverage_p10_p90 !== undefined)
    out.push({
      key: 'coverage',
      model: `${Math.round(m.coverage_p10_p90 * 100)}%`,
      baseline:
        m.baseline_coverage_p10_p90 === undefined
          ? undefined
          : `${Math.round(m.baseline_coverage_p10_p90 * 100)}%`,
    });
  if (m.states_won !== undefined && m.states !== undefined)
    out.push({ key: 'states', model: `${m.states_won} / ${m.states}` });
  if (m.test_year !== undefined) out.push({ key: 'testYear', model: String(m.test_year) });
  return out;
}

/** M8: coverage target for P10–P90 ranges (80% by construction). */
export const COVERAGE_TARGET = 0.8;

/** Realised vs predicted rows for the page: coverage as %, and whether it is near the target. */
export function outcomeRows(res: AdminMlRes) {
  return (res.outcomes ?? []).map((o) => ({
    ...o,
    coveragePct: o.coverage === null ? null : Math.round(o.coverage * 100),
    /** Within 10 points of 80%: the ranges are honest. */
    onTarget: o.coverage === null ? null : Math.abs(o.coverage - COVERAGE_TARGET) <= 0.1,
    feedbackTotal: o.feedback.yes + o.feedback.partly + o.feedback.no,
  }));
}

/** Drift per active trained model, flagged first. */
export function driftRows(res: AdminMlRes) {
  return Object.entries(res.drift?.models ?? {})
    .map(([model, d]) => ({ model, ...d }))
    .sort((a, b) => Number(b.flagged) - Number(a.flagged) || a.model.localeCompare(b.model));
}
