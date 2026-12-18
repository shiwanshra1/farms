import type { ModelUsage } from '@anvaddya/server';
import { mergeHist, type LiveHist } from '@anvaddya/shared';
import type { Env } from '../env';
import { istDate } from '../lib/d1Budget';

const UPSERT = `INSERT INTO ml_runs (date, model, model_version, predictions, baseline_used, missing_inputs, hist) VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (date, model, model_version) DO UPDATE SET predictions = predictions + excluded.predictions,
    baseline_used = baseline_used + excluded.baseline_used, missing_inputs = missing_inputs + excluded.missing_inputs,
    hist = COALESCE(excluded.hist, hist)`;

/**
 * Adds one engine run's counters to today's `ml_runs` rows (M6): one row per model and version a
 * day, one upsert per model (≤ 5 row writes per plan). M8: `hists` (binned inputs of a trained
 * model with a training reference) are merged into the row's `hist`: 1 D1 read per such model. Two
 * plans at the same moment may lose one histogram update; drift needs trends, not exact counts.
 * Never fails the plan: a D1 error (e.g. the daily write limit) is swallowed.
 */
export async function recordMlRuns(
  env: Env,
  usage: ModelUsage,
  today = istDate(),
  hists: Record<string, LiveHist> = {},
): Promise<number> {
  const rows = Object.entries(usage);
  if (!rows.length) return 0;
  try {
    const merged: Record<string, string> = {};
    for (const [model, h] of Object.entries(hists)) {
      const u = usage[model];
      if (!u) continue;
      const prev = await env.DB.prepare(
        'SELECT hist FROM ml_runs WHERE date = ? AND model = ? AND model_version = ?',
      )
        .bind(today, model, u.modelVersion)
        .first<{ hist: string | null }>();
      merged[model] = JSON.stringify(
        mergeHist(prev?.hist ? (JSON.parse(prev.hist) as LiveHist) : null, h),
      );
    }
    const stmt = env.DB.prepare(UPSERT);
    await env.DB.batch(
      rows.map(([model, u]) =>
        stmt.bind(
          today,
          model,
          u.modelVersion,
          u.predictions,
          u.baselineUsed,
          u.missingInputs,
          merged[model] ?? null,
        ),
      ),
    );
    return rows.length;
  } catch {
    return 0;
  }
}
