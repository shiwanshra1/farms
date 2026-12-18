import {
  DRIFT,
  driftReport,
  farmLog,
  mergeHist,
  outcomeStats,
  path,
  recommendation,
  cropPlan,
  type DriftReport,
  type LiveHist,
  type OutcomePair,
} from '@anvaddya/shared';
import type { Firestore } from '@anvaddya/server';
import type { Env } from '../env';
import { firestore } from '../lib/firebase';
import { istDate } from '../lib/d1Budget';
import { activeModels, ML_DRIFT_KEY, ML_MONITOR_KEY } from '../ml/models';

/**
 * M8 weekly model monitoring (§6.8 stage 10), run from the `daily` cron once 7 days have passed:
 *  1. Drift: 7 days of binned inputs (`ml_runs.hist`) of each active trained model against its
 *     training histogram (PSI); the result goes to KV `ml:drift` for the console.
 *  2. Outcomes: final harvests and feedback logged since the last run, joined to the plan's
 *     predicted ranges, become counters per model version and month in D1 `ml_outcomes`.
 * Personal data never leaves Firestore: only versions, months and counts are written.
 * Cost a week: ≤ 2 D1 reads + 2 KV writes for drift; 2 log queries plus per final harvest about 3
 * reads (plan, recommendation, its harvest logs), per feedback 2; ≤ MAX_LOGS logs; ≤ 5 D1 upserts per log.
 */
export const MAX_LOGS = 300;

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export interface MonitorState {
  lastRun: string;
  /** Logs dated on or after this day are not counted yet. */
  outcomesSince: string;
}
export interface DriftStore {
  computedAt: string;
  models: Record<string, { modelVersion: string } & DriftReport>;
}

/** Drift of every active trained model that carries a training histogram. */
export async function checkDrift(
  env: Env,
  today: string,
  now = Date.now(),
): Promise<DriftStore['models']> {
  const out: DriftStore['models'] = {};
  for (const [id, file] of Object.entries(await activeModels(env, now))) {
    if (!file?.inputHist) continue;
    const rows = await env.DB.prepare(
      'SELECT hist FROM ml_runs WHERE model = ? AND model_version = ? AND date >= ? AND hist IS NOT NULL',
    )
      .bind(id, file.modelVersion, addDays(today, -6))
      .all<{ hist: string }>();
    let live: LiveHist = {};
    for (const r of rows.results) live = mergeHist(live, JSON.parse(r.hist) as LiveHist);
    out[id] = { modelVersion: file.modelVersion, ...driftReport(file.inputHist, live, DRIFT) };
  }
  return out;
}

type Row = {
  harvests: number;
  inside: number;
  absErr: number;
  yes: number;
  partly: number;
  no: number;
};
const KEY = (period: string, model: string, version: string) => `${period}|${model}|${version}`;

/** Final harvests and feedback logged in [since, until) → `ml_outcomes` counters. Returns the logs counted. */
export async function collectOutcomes(
  env: Env,
  since: string,
  until: string,
  /** Firestore, or a stand-in with the same two calls (tests). */
  fs: Pick<Firestore, 'get' | 'query'> = firestore(env),
): Promise<{ harvests: number; feedback: number }> {
  const inWindow = (kind: string) =>
    fs.query('logs', {
      allDescendants: true,
      where: [
        ['kind', 'EQUAL', kind],
        ['date', 'GREATER_THAN_OR_EQUAL', since],
        ['date', 'LESS_THAN', until],
      ],
      limit: MAX_LOGS,
    });
  const [harvestDocs, feedbackDocs] = await Promise.all([
    inWindow('harvest'),
    inWindow('feedback'),
  ]);
  const farmerOf = (p: string) => /farmers\/([^/]+)\//.exec(p)?.[1];
  const rows = new Map<string, Row>();
  const row = (k: string) => {
    let r = rows.get(k);
    if (!r) rows.set(k, (r = { harvests: 0, inside: 0, absErr: 0, yes: 0, partly: 0, no: 0 }));
    return r;
  };

  /** The plan and the recommendation it came from, or null. */
  async function planAndRec(farmerId: string, planId: string) {
    const plan = cropPlan
      .partial()
      .safeParse((await fs.get(path.cropPlan(farmerId, planId)))?.data);
    if (!plan.success || !plan.data.recommendationId) return null;
    const rec = recommendation
      .partial()
      .safeParse((await fs.get(path.recommendation(plan.data.recommendationId)))?.data);
    return rec.success ? { plan: plan.data, rec: rec.data } : null;
  }

  let harvests = 0;
  for (const d of harvestDocs) {
    const log = farmLog.safeParse(d.data);
    const farmerId = farmerOf(d.path);
    if (!log.success || log.data.kind !== 'harvest' || !log.data.lastPicking || !farmerId) continue;
    const pr = await planAndRec(farmerId, log.data.planId);
    const predicted = pr?.plan.variantId ? pr.rec.predicted?.[pr.plan.variantId] : undefined;
    if (!pr || !predicted || !pr.plan.areaAcres) continue;
    // Every picking of this plan: total quintals and the price of what was sold.
    const all = (
      await fs.query('logs', {
        parent: path.farmer(farmerId),
        where: [['planId', 'EQUAL', log.data.planId]],
      })
    )
      .map((x) => farmLog.safeParse(x.data))
      .flatMap((x) => (x.success && x.data.kind === 'harvest' ? [x.data] : []));
    const qtl = all.reduce((n, h) => n + (h.qtyUnit === 'kg' ? h.qty / 100 : h.qty), 0);
    const sold = all.filter((h) => h.priceRsPerQtl !== undefined && h.qty > 0);
    const soldQtl = sold.reduce((n, h) => n + (h.qtyUnit === 'kg' ? h.qty / 100 : h.qty), 0);
    const price = soldQtl
      ? sold.reduce(
          (n, h) => n + h.priceRsPerQtl! * (h.qtyUnit === 'kg' ? h.qty / 100 : h.qty),
          0,
        ) / soldQtl
      : undefined;
    const period = log.data.date.slice(0, 7);
    const add = (model: string, pair: OutcomePair) => {
      const version = pr.rec.modelVersions?.[model];
      if (!version) return;
      const s = outcomeStats([pair]);
      const r = row(KEY(period, model, version));
      r.harvests += s.n;
      r.inside += s.inside;
      r.absErr += s.absErr;
    };
    add('yield', { ...predicted.yield, actual: qtl / pr.plan.areaAcres });
    if (price !== undefined) add('price', { ...predicted.price, actual: price });
    harvests++;
  }

  let feedback = 0;
  for (const d of feedbackDocs) {
    const log = farmLog.safeParse(d.data);
    const farmerId = farmerOf(d.path);
    if (!log.success || log.data.kind !== 'feedback' || !farmerId) continue;
    const pr = await planAndRec(farmerId, log.data.planId);
    if (!pr?.rec.modelVersions) continue;
    const period = log.data.date.slice(0, 7);
    for (const [model, version] of Object.entries(pr.rec.modelVersions))
      row(KEY(period, model, version))[log.data.adviceRight]++;
    feedback++;
  }

  if (rows.size) {
    const stmt = env.DB.prepare(
      `INSERT INTO ml_outcomes (period, model, model_version, harvests, inside, abs_err, feedback_yes, feedback_partly, feedback_no)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (period, model, model_version) DO UPDATE SET harvests = harvests + excluded.harvests,
         inside = inside + excluded.inside, abs_err = abs_err + excluded.abs_err,
         feedback_yes = feedback_yes + excluded.feedback_yes, feedback_partly = feedback_partly + excluded.feedback_partly,
         feedback_no = feedback_no + excluded.feedback_no`,
    );
    await env.DB.batch(
      [...rows].map(([k, r]) => {
        const [period, model, version] = k.split('|') as [string, string, string];
        return stmt.bind(
          period,
          model,
          version,
          r.harvests,
          r.inside,
          Math.round(r.absErr * 100) / 100,
          r.yes,
          r.partly,
          r.no,
        );
      }),
    );
  }
  return { harvests, feedback };
}

/** Called by the `daily` cron: does the weekly work once 7 days have passed (or when forced). */
export async function runMlMonitor(
  env: Env,
  opts: { now?: Date; force?: boolean; fs?: Pick<Firestore, 'get' | 'query'> } = {},
): Promise<
  | { skipped: true }
  | { drift: DriftStore['models']; outcomes: { harvests: number; feedback: number } }
> {
  const now = opts.now ?? new Date();
  const today = istDate(now.getTime());
  const state = (await env.KV.get(ML_MONITOR_KEY, 'json')) as MonitorState | null;
  if (!opts.force && state && daysBetween(state.lastRun, today) < 7) return { skipped: true };
  const drift = await checkDrift(env, today, now.getTime());
  await env.KV.put(
    ML_DRIFT_KEY,
    JSON.stringify({ computedAt: today, models: drift } satisfies DriftStore),
  );
  // The first run looks back 5 weeks; later runs start where the last one stopped.
  const outcomes = await collectOutcomes(
    env,
    state?.outcomesSince ?? addDays(today, -35),
    today,
    opts.fs,
  );
  await env.KV.put(
    ML_MONITOR_KEY,
    JSON.stringify({ lastRun: today, outcomesSince: today } satisfies MonitorState),
  );
  return { drift, outcomes };
}
