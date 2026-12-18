import { Hono } from 'hono';
import {
  BASELINE_VERSIONS,
  adminMlRes,
  loadModel,
  mlActiveReq,
  mlOutlookReq,
  mlRegistryEntry,
  type AdminMlRes,
  type MlRegistryEntry,
} from '@anvaddya/shared';
import { z } from 'zod';
import type { AppEnv, Env } from '../env';
import { ApiError } from '../lib/errors';
import { validateJson } from '../lib/validate';
import { audit } from '../lib/audit';
import { istDate } from '../lib/d1Budget';
import { requireAdmin, requireAuth, requireStaff } from '../middleware/auth';
import {
  MAX_MODEL_NODES,
  ML_ACTIVE_KEY,
  ML_DRIFT_KEY,
  ML_OUTLOOK_KEY,
  ML_REGISTRY_KEY,
  SERVED_MODELS,
  mlModelKey,
  nodeCount,
  resetModelCache,
} from '../ml/models';

/**
 * K1 ML and data (console): what models exist, which is live, how fresh the feature store is, and
 * the founder's seasonal outlook entry. Approving or withdrawing a model and the outlook entry are
 * admin-only and audited. No personal data anywhere on this page.
 */

async function safe<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch {
    return null; // table not loaded yet
  }
}

async function readRegistry(env: Env): Promise<MlRegistryEntry[]> {
  const r = z.array(mlRegistryEntry).safeParse(await env.KV.get(ML_REGISTRY_KEY, 'json'));
  return r.success ? r.data : [];
}

async function readActive(env: Env): Promise<Record<string, string>> {
  const r = z.record(z.string(), z.string()).safeParse(await env.KV.get(ML_ACTIVE_KEY, 'json'));
  return r.success ? r.data : {};
}

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const adminMl = new Hono<AppEnv>()
  /**
   * GET /v1/admin/ml (staff). Cost: 4 KV reads; 6 D1 queries (the counts scan their tables: about
   * 40k rows read in all, far inside D1's 5M a day), 0 Firestore reads.
   */
  .get('/', requireAuth, requireStaff, async (c) => {
    const env = c.env;
    const since = addDays(istDate(), -6);
    const [driftRaw, outcomes, registry, active, outlookRaw, cells, stats, outlook, auto, usage] =
      await Promise.all([
        env.KV.get(ML_DRIFT_KEY, 'json'),
        safe(
          async () =>
            (
              await env.DB.prepare(
                `SELECT model, model_version, SUM(harvests) AS h, SUM(inside) AS i, SUM(abs_err) AS e,
              SUM(feedback_yes) AS y, SUM(feedback_partly) AS p, SUM(feedback_no) AS n
             FROM ml_outcomes GROUP BY model, model_version ORDER BY model, model_version LIMIT 100`,
              ).all<{
                model: string;
                model_version: string;
                h: number;
                i: number;
                e: number;
                y: number;
                p: number;
                n: number;
              }>()
            ).results,
        ),
        readRegistry(env),
        readActive(env),
        env.KV.get(ML_OUTLOOK_KEY, 'json'),
        safe(() =>
          env.DB.prepare('SELECT COUNT(*) AS n, MAX(built_at) AS b FROM cell_features').first<{
            n: number;
            b: string | null;
          }>(),
        ),
        safe(() =>
          env.DB.prepare('SELECT COUNT(*) AS n, MAX(year) AS y FROM district_crop_stats').first<{
            n: number;
            y: number | null;
          }>(),
        ),
        safe(() =>
          env.DB.prepare('SELECT COUNT(*) AS n, MAX(month) AS m FROM outlook_history').first<{
            n: number;
            m: string | null;
          }>(),
        ),
        safe(() =>
          env.DB.prepare(
            'SELECT month, enso_phase, oni, iod FROM outlook_history ORDER BY month DESC LIMIT 1',
          ).first<{
            month: string;
            enso_phase: string | null;
            oni: number | null;
            iod: number | null;
          }>(),
        ),
        safe(
          async () =>
            (
              await env.DB.prepare(
                'SELECT date, model, model_version, predictions, baseline_used, missing_inputs FROM ml_runs WHERE date >= ? ORDER BY date DESC, model LIMIT 200',
              )
                .bind(since)
                .all<{
                  date: string;
                  model: string;
                  model_version: string;
                  predictions: number;
                  baseline_used: number;
                  missing_inputs: number;
                }>()
            ).results,
        ),
      ]);
    const outlookEntry = mlOutlookReq.shape.outlook.safeParse(outlookRaw);
    const res: AdminMlRes = {
      registry,
      active,
      baselines: { ...BASELINE_VERSIONS },
      served: [...SERVED_MODELS],
      data: {
        cellFeatures: cells ? { rows: Number(cells.n), builtAt: cells.b } : null,
        districtCropStats: stats
          ? { rows: Number(stats.n), lastYear: stats.y === null ? null : Number(stats.y) }
          : null,
        outlookHistory: outlook ? { rows: Number(outlook.n), lastMonth: outlook.m } : null,
      },
      usage: (usage ?? []).map((u) => ({
        date: u.date,
        model: u.model,
        modelVersion: u.model_version,
        predictions: Number(u.predictions),
        baselineUsed: Number(u.baseline_used),
        missingInputs: Number(u.missing_inputs),
      })),
      outlook: outlookEntry.success ? outlookEntry.data : null,
      drift: adminMlRes.shape.drift.safeParse(driftRaw).data ?? null,
      outcomes: (outcomes ?? []).map((o) => {
        const h = Number(o.h);
        return {
          model: o.model,
          modelVersion: o.model_version,
          harvests: h,
          coverage: h ? Math.round((Number(o.i) / h) * 1000) / 1000 : null,
          meanAbsError: h ? Math.round((Number(o.e) / h) * 100) / 100 : null,
          feedback: { yes: Number(o.y), partly: Number(o.p), no: Number(o.n) },
        };
      }),
      outlookAuto: auto
        ? { month: auto.month, enso: auto.enso_phase, oni: auto.oni, iod: auto.iod }
        : null,
    };
    return c.json(adminMlRes.parse(res));
  })

  /**
   * POST /v1/admin/ml/active (admin): make an uploaded trained version live for its model, or
   * `modelVersion: null` to go back to the baseline. The file must be in the registry and load in
   * the evaluator within the CPU budget. Other Worker isolates pick it up within 5 minutes.
   * Cost: 2–3 KV reads, 1 KV write, 1 D1 audit row.
   */
  .post('/active', requireAuth, requireAdmin, validateJson(mlActiveReq), async (c) => {
    const { model, modelVersion } = c.get('body');
    if (!(SERVED_MODELS as readonly string[]).includes(model)) {
      throw new ApiError(
        400,
        'model_not_served',
        `The Worker cannot run a trained ${model} model yet.`,
      );
    }
    const active = await readActive(c.env);
    const before = active[model] ?? null;
    let entry: MlRegistryEntry | undefined;
    if (modelVersion) {
      entry = (await readRegistry(c.env)).find(
        (e) => e.model === model && e.modelVersion === modelVersion,
      );
      if (!entry)
        throw new ApiError(404, 'model_not_found', 'That model version has not been uploaded.');
      const file = loadModel(await c.env.KV.get(mlModelKey(modelVersion), 'json'));
      if (!file || file.model !== model || nodeCount(file) > MAX_MODEL_NODES) {
        throw new ApiError(
          409,
          'model_invalid',
          'That model file does not load. Publish it again.',
        );
      }
      active[model] = modelVersion;
    } else {
      delete active[model];
    }
    await c.env.KV.put(ML_ACTIVE_KEY, JSON.stringify(active));
    resetModelCache();
    await audit(c.env, c.get('user').uid, modelVersion ? 'ml_activate' : 'ml_deactivate', model, {
      from: before,
      to: modelVersion,
      ...(entry ? { metrics: entry.metrics } : {}),
    });
    return c.json({ active });
  })

  /** PUT /v1/admin/ml/outlook (admin): the seasonal outlook entry (C13), or null to remove it. 1 KV write, 1 audit row. */
  .put('/outlook', requireAuth, requireAdmin, validateJson(mlOutlookReq), async (c) => {
    const { outlook } = c.get('body');
    if (outlook) await c.env.KV.put(ML_OUTLOOK_KEY, JSON.stringify(outlook));
    else await c.env.KV.delete(ML_OUTLOOK_KEY);
    await audit(
      c.env,
      c.get('user').uid,
      'ml_outlook',
      outlook?.asOf ?? 'removed',
      outlook ? { enso: outlook.enso, iod: outlook.iod, imd: outlook.imdMonsoon ?? null } : {},
    );
    return c.json({ outlook });
  });
