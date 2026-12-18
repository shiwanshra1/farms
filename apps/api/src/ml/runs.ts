import type { ModelUsage } from '@anvaddya/server';
import type { Env } from '../env';
import { istDate } from '../lib/d1Budget';

const UPSERT = `INSERT INTO ml_runs (date, model, model_version, predictions, baseline_used, missing_inputs) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT (date, model, model_version) DO UPDATE SET predictions = predictions + excluded.predictions,
    baseline_used = baseline_used + excluded.baseline_used, missing_inputs = missing_inputs + excluded.missing_inputs`;

/**
 * Adds one engine run's counters to today's `ml_runs` rows (M6). One upsert per model (≤ 5 row
 * writes per plan). Never fails the plan: a D1 error (e.g. the daily write limit) is swallowed.
 */
export async function recordMlRuns(
  env: Env,
  usage: ModelUsage,
  today = istDate(),
): Promise<number> {
  const rows = Object.entries(usage);
  if (!rows.length) return 0;
  try {
    const stmt = env.DB.prepare(UPSERT);
    await env.DB.batch(
      rows.map(([model, u]) =>
        stmt.bind(today, model, u.modelVersion, u.predictions, u.baselineUsed, u.missingInputs),
      ),
    );
    return rows.length;
  } catch {
    return 0;
  }
}
