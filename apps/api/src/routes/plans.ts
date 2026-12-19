import { Hono } from 'hono';
import { z } from 'zod';
import {
  CROP_COMMODITIES,
  costsWithLogs,
  cropProjection,
  recommend,
  sendPush,
  type VerifiedUser,
} from '@anvaddya/server';
import {
  SCHEMA_VERSION,
  col,
  id as idSchema,
  sub,
  localDate,
  path,
  historyEntry,
  cropPlan as cropPlanSchema,
  lgdCode,
  projectionRes,
  type ProjectionRes,
  plot as plotSchema,
  type Farmer,
  type Recommendation,
  type User,
  engineSnapshotOf,
  histOf,
  type LiveHist,
  type EngineInput,
} from '@anvaddya/shared';
import { rebuildHome } from '../jobs/homeBuilder';
import type { AppEnv, Env } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig, firestore } from '../lib/firebase';
import { farmerIdOf } from '../lib/claims';
import { validateJson } from '../lib/validate';
import { requireAuth, requireRole, requireStaff } from '../middleware/auth';
import { CONTENT_BUNDLE_KEY, fullBundle, type FullBundle } from '../content/bundle';
import { audit } from '../lib/audit';
import { pushText } from '../i18n/push';
import { AGMARK_DISTRICTS } from '../mandi/districtMap';
import { cachedForecast, monthlySeries, sameMonthMedian } from '../mandi/forecastData';
import { latestMsp } from '../content/bundle';
import { mlInputs } from '../ml/features';
import { activeModels } from '../ml/models';
import { recordMlRuns } from '../ml/runs';

/**
 * Plan routes (B5, TRD §9). PROPOSED for packages/shared/src/api.ts (founder-gated): the request
 * and response schemas below. The console reads and approves through these or directly in
 * Firestore (rules allow staff updates in their zone).
 */
export const planRequestReq = z.object({
  plotId: idSchema,
  /** Staff asking for a farmer. Farmers use their own (from the token). */
  farmerId: idSchema.optional(),
  /** Default: today in IST. */
  targetSowDate: localDate.optional(),
  /** The crop the farmer plans to grow, if any: the plan then lists up to 3 better options. */
  named: z.string().min(1).max(40).optional(),
});
export const planApproveReq = z.object({
  note: z.string().max(1000).optional(),
  /** The approver may adjust the area split; variants must come from the ranking. */
  mix: z
    .array(z.object({ variantId: z.string().min(1), share: z.number().min(0).max(1) }))
    .min(1)
    .max(3)
    .optional(),
});
export const planRes = z.object({
  id: idSchema,
  status: z.enum(['requested', 'draft', 'approved', 'rejected', 'sent']),
  engineVersion: z.string().optional(),
  pushed: z.number().int().optional(),
});
export type PlanRes = z.infer<typeof planRes>;

/** The plot and history fields the engine reads (validated: Firestore data is outside the Worker). */
const engineFields = plotSchema.pick({
  agroRegionId: true,
  districtId: true,
  soilType: true,
  waterSources: true,
  floodProne: true,
});
/** Optional plot fields the ML inputs use (older plots may lack them). */
const mlFields = plotSchema.pick({ h3Cell: true, areaAcres: true }).partial();
const historyFields = historyEntry.pick({ cropId: true, season: true, year: true, problems: true });

const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function loadBundle(env: Env): Promise<FullBundle> {
  const raw = await env.KV.get(CONTENT_BUNDLE_KEY);
  if (!raw)
    throw new ApiError(503, 'content_unavailable', 'No content bundle has been published yet.');
  return fullBundle.parse(JSON.parse(raw));
}

/** The caller may act for this farmer: the farmer themself, an admin, or staff of the farmer's zone. */
function mayActFor(user: VerifiedUser, farmerId: string, zoneId: string | undefined): boolean {
  if (user.role === 'farmer' || user.role === 'partner') return farmerIdOf(user) === farmerId;
  if (user.role === 'admin') return true;
  return (
    (user.role === 'agent' || user.role === 'zone_manager') &&
    !!zoneId &&
    (user.zones ?? []).includes(zoneId)
  );
}

/**
 * Runs the engine for a recommendation's plot: 1 plot read, 1 history query, 1 KV read (bundle),
 * up to 3 D1 reads (cell features, district yields, outlook; B15), KV for active models (cached
 * per isolate; M6). The caller adds ≤ 5 `ml_runs` row writes.
 */
async function runEngine(
  env: Env,
  farmerId: string,
  plotId: string,
  targetSowDate: string,
  named?: string,
) {
  const fs = firestore(env);
  const raw = (await fs.get(path.plot(farmerId, plotId)))?.data;
  if (!raw) throw new ApiError(404, 'plot_not_found', 'No such plot.');
  const plot = engineFields.safeParse(raw);
  if (!plot.success)
    throw new ApiError(409, 'plot_incomplete', 'Mark soil and water for this plot first.');
  const bundle = await loadBundle(env);
  // M-NEXT (B16): this plot's history only, plus its harvested crop plans as seasons grown
  // (+1 query: a plot has a few plans a year).
  const [historyDocs, harvested] = await Promise.all([
    fs.query(sub.history, { parent: path.farmer(farmerId) }),
    fs
      .query(sub.cropPlans, {
        parent: path.farmer(farmerId),
        where: [
          ['plotId', 'EQUAL', plotId],
          ['status', 'EQUAL', 'harvested'],
        ],
        limit: 20,
      })
      .catch(() => []),
  ]);
  const history = [
    ...historyDocs
      .filter((d) => (d.data as { plotId?: unknown }).plotId === undefined || (d.data as { plotId?: unknown }).plotId === plotId)
      .map((d) => historyFields.safeParse(d.data))
      .flatMap((r) => (r.success ? [r.data] : [])),
    ...harvested.flatMap((d) => {
      const p = d.data as { cropId?: unknown; variantId?: unknown; sowDate?: unknown };
      const v = bundle.variants.find((x) => x.id === p.variantId);
      if (typeof p.cropId !== 'string' || typeof p.sowDate !== 'string' || !v) return [];
      return [{ cropId: p.cropId, season: v.season, year: Number(p.sowDate.slice(0, 4)), problems: [] }];
    }),
  ];
  const extra = mlFields.safeParse(raw);
  const districtLgd = lgdCode.safeParse(plot.data.districtId).success
    ? plot.data.districtId
    : AGMARK_DISTRICTS.content[plot.data.districtId];
  const ml = await mlInputs(env, {
    h3Cell: extra.success ? extra.data.h3Cell : undefined,
    districtLgd,
    today: istToday(),
  });
  // Active trained models (KV, cached per isolate). A listed but broken model is passed as an
  // invalid file so the engine falls back and counts baselineUsed.
  const trained = await activeModels(env);
  const models = Object.fromEntries(
    Object.entries(trained).map(([id, m]) => [id, m ?? { invalid: true }]),
  );
  const input: EngineInput = {
    plot: {
      ...plot.data,
      ...(extra.success && extra.data.areaAcres ? { areaAcres: extra.data.areaAcres } : {}),
    },
    targetSowDate,
    history,
    ...ml,
    ...(named ? { named } : {}),
    models,
    content: {
      crops: bundle.crops,
      variants: bundle.variants,
      riskCalendar: bundle.riskCalendar,
      ...(bundle.compatibility ? { compatibility: bundle.compatibility } : {}),
      ...(bundle.combos ? { combos: bundle.combos } : {}),
      ...(bundle.livestock ? { livestock: bundle.livestock } : {}),
      ...(bundle.rotations ? { rotations: bundle.rotations } : {}),
      medianRsPerQtl: Object.fromEntries(
        Object.entries(bundle.mandis.medianRsPerQtlByCrop).filter(
          (e): e is [string, number] => typeof e[1] === 'number',
        ),
      ),
    },
  };
  const out = recommend(input);
  // M8: inputs of each trained model that answered, binned with its training edges (drift).
  const hists: Record<string, LiveHist> = {};
  for (const [id, file] of Object.entries(trained)) {
    if (file?.inputHist && out.usage[id]?.modelVersion === file.modelVersion)
      hists[id] = histOf(Object.values(out.featureRows), file.inputHist);
  }
  // M7: what the plan was made from, so the phone re-scores it offline with the same engine.
  return { ...out, engineInputs: engineSnapshotOf(input, out), hists };
}

export const plans = new Hono<AppEnv>()
  /**
   * POST /v1/plans/request: a farmer (or staff for a farmer) asks for a plan for one plot. Runs the
   * engine at once and stores the result as a `draft` for approval. Cost: 2 reads + 1 history
   * query, 1 write, up to 3 D1 reads.
   */
  .post('/request', requireAuth, validateJson(planRequestReq), async (c) => {
    const user = c.get('user');
    const body = c.get('body');
    const farmerId = farmerIdOf(user) ?? body.farmerId;
    if (!farmerId) throw new ApiError(400, 'invalid_request', 'farmerId: required for staff.');
    const fs = firestore(c.env);
    const farmer = (await fs.get<Farmer>(path.farmer(farmerId)))?.data;
    if (!farmer) throw new ApiError(404, 'farmer_not_found', 'No such farmer.');
    if (!mayActFor(user, farmerId, farmer.zoneId))
      throw new ApiError(403, 'forbidden', 'You do not have access to this.');

    const targetSowDate = body.targetSowDate ?? istToday();
    const out = await runEngine(c.env, farmerId, body.plotId, targetSowDate, body.named);
    await recordMlRuns(c.env, out.usage, undefined, out.hists);
    const now = new Date().toISOString();
    const doc: Omit<Recommendation, 'createdAt' | 'updatedAt'> & Record<string, unknown> = {
      farmerId,
      plotId: body.plotId,
      ...(farmer.zoneId ? { zoneId: farmer.zoneId } : {}),
      targetSowDate,
      ranked: out.ranked,
      mix: out.mix,
      status: 'draft',
      engineVersion: out.engineVersion,
      modelVersions: out.modelVersions,
      engineInputs: out.engineInputs,
      predicted: out.predicted,
      ...(body.named ? { named: body.named, alternatives: out.alternatives } : {}),
      quick: out.quick,
      combos: out.combos,
      schemaVersion: SCHEMA_VERSION,
    };
    const id = await fs.add(col.recommendations, { ...doc, createdAt: now, updatedAt: now });
    return c.json({ id, status: 'draft', engineVersion: out.engineVersion } satisfies PlanRes, 201);
  })

  /**
   * GET /v1/plans/:planId/projection (UX 1.1 §10): growth, cost, yield, price at harvest, income and
   * profit ranges for one crop plan. Farmers: their own; staff: `?farmerId=` in their zone.
   * Cost: 2 Firestore reads, 1 KV read (bundle), the forecast's KV/D1 reads (cached for the day).
   */
  .get('/:planId/projection', requireAuth, async (c) => {
    const user = c.get('user');
    const farmerId = farmerIdOf(user) ?? c.req.query('farmerId');
    if (!farmerId || !idSchema.safeParse(farmerId).success)
      throw new ApiError(400, 'invalid_query', 'farmerId: required for staff.');
    const planId = c.req.param('planId');
    if (!idSchema.safeParse(planId).success)
      throw new ApiError(400, 'invalid_query', 'Check the plan id.');
    const fs = firestore(c.env);
    const farmer = (await fs.get<Farmer>(path.farmer(farmerId)))?.data;
    if (!farmer) throw new ApiError(404, 'farmer_not_found', 'No such farmer.');
    if (!mayActFor(user, farmerId, farmer.zoneId))
      throw new ApiError(403, 'forbidden', 'You do not have access to this.');
    const planRaw = (await fs.get(path.cropPlan(farmerId, planId)))?.data;
    const plan = cropPlanSchema
      .pick({ cropId: true, variantId: true, sowDate: true, areaAcres: true, costs: true })
      .safeParse(planRaw);
    if (!plan.success) throw new ApiError(404, 'not_found', 'No such crop plan.');
    // A24: costs logged with actions add up into "My actual costs" (1 query, a few dozen docs a season).
    const logs = await fs
      .query(sub.logs, {
        parent: path.farmer(farmerId),
        where: [['planId', 'EQUAL', planId]],
        limit: 500,
      })
      .catch(() => []);
    const costs = costsWithLogs(
      plan.data.costs,
      logs.map((l) => l.data as Record<string, unknown>),
    );

    const bundle = await loadBundle(c.env);
    const variant = bundle.variants.find((v) => v.id === plan.data.variantId);
    if (!variant)
      throw new ApiError(409, 'variant_unknown', 'This crop is not in the current content.');
    const districtLgd = lgdCode.safeParse(farmer.districtId).success
      ? farmer.districtId
      : AGMARK_DISTRICTS.content[farmer.districtId];
    const commodities = CROP_COMMODITIES[plan.data.cropId] ?? [];
    const today = istToday();
    const fc =
      districtLgd && commodities.length
        ? (
            await cachedForecast(
              c.env,
              { district: districtLgd, commodity: plan.data.cropId, granularity: 'month' },
              commodities,
              today,
            )
          ).forecast
        : null;
    const sowEnd = new Date(
      Date.parse(`${plan.data.sowDate}T00:00:00Z`) + (variant.durationDays - 7) * 86_400_000,
    )
      .toISOString()
      .slice(0, 7);
    const sameMonth =
      districtLgd && commodities.length && !fc?.points.some((p) => p.period === sowEnd)
        ? sameMonthMedian(
            (await monthlySeries(c.env, districtLgd, undefined, commodities)).points,
            sowEnd,
          )
        : undefined;
    const commodity = bundle.commodities?.find((x) => x.cropId === plan.data.cropId);
    const projection = cropProjection({
      planId,
      plan: { ...plan.data, ...(costs ? { costs } : {}) },
      variant,
      costRows: bundle.costs?.filter((r) => r.cropId === plan.data.cropId),
      stateId: farmer.stateId,
      ...(bundle.thresholds11 ? { thresholds: bundle.thresholds11 } : {}),
      forecast: fc,
      sameMonthMedianRs: sameMonth,
      mspRsPerQtl: latestMsp(bundle, plan.data.cropId),
      storable: commodity?.storable ?? false,
      maxStorageMonths: commodity?.maxStorageMonths ?? 0,
      today,
    });
    if (!projection) throw new ApiError(409, 'no_price', 'No price data for this crop here yet.');
    return c.json(projectionRes.parse({ projection }) satisfies ProjectionRes);
  })

  /** POST /v1/plans/:id/run: staff re-run the engine (new content or engine version). */
  .post('/:id/run', requireAuth, requireStaff, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const fs = firestore(c.env);
    const rec = (await fs.get<Recommendation>(path.recommendation(id)))?.data;
    if (!rec) throw new ApiError(404, 'not_found', 'No such plan.');
    if (!mayActFor(user, rec.farmerId, rec.zoneId))
      throw new ApiError(403, 'forbidden', 'You do not have access to this.');
    if (rec.status === 'approved' || rec.status === 'sent') {
      throw new ApiError(
        409,
        'already_approved',
        'This plan was already approved. Ask for a new one.',
      );
    }
    const out = await runEngine(c.env, rec.farmerId, rec.plotId, rec.targetSowDate, rec.named);
    await recordMlRuns(c.env, out.usage, undefined, out.hists);
    await fs.set(
      path.recommendation(id),
      {
        ranked: out.ranked,
        mix: out.mix,
        status: 'draft',
        engineVersion: out.engineVersion,
        modelVersions: out.modelVersions,
        engineInputs: out.engineInputs,
        predicted: out.predicted,
        ...(rec.named ? { alternatives: out.alternatives } : {}),
        quick: out.quick,
      combos: out.combos,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
    return c.json({ id, status: 'draft', engineVersion: out.engineVersion } satisfies PlanRes);
  })

  /**
   * POST /v1/plans/:id/approve: a zone manager or admin approves a draft, then the farmer gets a
   * push on each of their devices. Cost: 3 reads, 1–2 writes, 1 D1 audit row, ≤ 3 pushes.
   */
  .post(
    '/:id/approve',
    requireAuth,
    requireRole('zone_manager', 'admin'),
    validateJson(planApproveReq),
    async (c) => {
      const user = c.get('user');
      const id = c.req.param('id');
      const body = c.get('body');
      const fs = firestore(c.env);
      const rec = (await fs.get<Recommendation>(path.recommendation(id)))?.data;
      if (!rec) throw new ApiError(404, 'not_found', 'No such plan.');
      if (!mayActFor(user, rec.farmerId, rec.zoneId))
        throw new ApiError(403, 'forbidden', 'You do not have access to this.');
      if (rec.status !== 'draft')
        throw new ApiError(
          409,
          'not_draft',
          `Only a draft can be approved (this one is ${rec.status}).`,
        );
      if (body.mix) {
        const known = new Set(
          rec.ranked.filter((r) => r.verdict !== 'avoid').map((r) => r.variantId),
        );
        const total = body.mix.reduce((n, m) => n + m.share, 0);
        if (body.mix.some((m) => !known.has(m.variantId)) || Math.abs(total - 1) > 0.011) {
          throw new ApiError(
            400,
            'invalid_mix',
            'mix: crops must come from the ranking and shares must add up to 1.',
          );
        }
      }

      const now = new Date().toISOString();
      await fs.set(
        path.recommendation(id),
        {
          status: 'approved',
          approvedBy: user.uid,
          updatedAt: now,
          ...(body.note ? { note: body.note } : {}),
          ...(body.mix ? { mix: body.mix } : {}),
        },
        { merge: true },
      );
      await audit(c.env, user.uid, 'approve_plan', id, {
        engineVersion: rec.engineVersion ?? null,
      });

      // Push to the farmer's devices. No service account (local emulators): nothing is sent.
      let pushed = 0;
      const cfg = firebaseConfig(c.env);
      const farmer = (await fs.get<Farmer>(path.farmer(rec.farmerId)))?.data;
      const tokens = farmer?.authUid
        ? ((await fs.get<User>(path.user(farmer.authUid)))?.data.fcmTokens ?? [])
        : [];
      if (cfg.sa && tokens.length) {
        const text = pushText(farmer?.language);
        for (const token of tokens) {
          const ok = await sendPush(
            cfg.sa,
            {
              token,
              title: text.planReadyTitle,
              body: text.planReadyBody,
              data: { kind: 'plan', id },
            },
            cfg.cache,
          );
          if (ok) pushed++;
        }
      }
      if (pushed)
        await fs.set(
          path.recommendation(id),
          { status: 'sent', updatedAt: new Date().toISOString() },
          { merge: true },
        );
      // B10: the farmer's home reflects the approval now, not at tomorrow's pass. Never fails the approval.
      await rebuildHome(c.env, rec.farmerId, fs).catch(() => false);
      return c.json({ id, status: pushed ? 'sent' : 'approved', pushed } satisfies PlanRes);
    },
  );
