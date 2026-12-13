import {
  CROP_COMMODITIES,
  buildSuggestions,
  cropHealth,
  cropProjection,
  docRef,
  weatherNowFrom,
  SUGGEST_DEFAULTS,
  type Firestore,
  type FsDoc,
  type SuggestCrop,
  type Where,
} from '@anvaddya/server';
import {
  SCHEMA_VERSION,
  addDays,
  computeTasks,
  cropDay,
  path,
  stageForDay,
  type AlertRef,
  type CropPlan,
  type DaySummary,
  type Farmer,
  type HomeDoc,
  type HourSummary,
  type NextTask,
  type CropStage,
  type PriceForecast,
  lgdCode,
  type Plot,
  type RiskEvent,
  type RiskFlagDoc,
} from '@anvaddya/shared';
import type { Env } from '../env';
import { z } from 'zod';
import { CONTENT_BUNDLE_KEY } from '../content/bundle';
import { firestore } from '../lib/firebase';
import { istToday } from './mandiImport';
import { riskAlertBody } from './alertSender';
import { AGMARK_DISTRICTS } from '../mandi/districtMap';
import { cachedForecast } from '../mandi/forecastData';

/**
 * B10 homeBuilder (TRD §7.3, §9.1): one pre-built `home/{farmerId}` per farmer so the Today screen
 * costs one read. The 06:00 IST cron starts a pass; each run takes the next FARMERS_PER_BATCH
 * farmers after a KV cursor, and the 10-minute cron continues the pass until the cursor is gone.
 *
 * Firestore cost per batch: 1 farmers query + 1 plots query + 1 cropPlans query (both by
 * `__name__` range, so the whole batch in one request each) + 1 weatherCells batchGet + 1 commit,
 * plus 1 riskEvents query per run. Reads ≈ farmers + their plots + running crops + cells; writes =
 * active farmers. That is 6 subrequests per batch, whatever the batch size.
 */
/**
 * CPU, not subrequests, sets the size: building and encoding a home costs ≈ 35 µs (measured in
 * Node), so 100 farmers plus parsing the replies stays under the free plan's 10 ms a run.
 * 1,000 active farmers take 10 runs: the 06:00 cron, then the 10-minute cron (≈ 07:40 IST).
 */
export const FARMERS_PER_BATCH = 100;
export const BATCHES_PER_RUN = 1;
export const HOME_CURSOR_KEY = 'cursor:homeBuilder';
/** Farmers who opened the app (bootstrap) in the last 30 days (TRD §9.1). */
export const ACTIVE_DAYS = 30;
const DAY_MS = 86_400_000;

type FarmerRow = Pick<Farmer, 'language' | 'districtId' | 'lastActiveAt' | 'deletedAt'> & Partial<Pick<Farmer, 'stateId' | 'villageId'>>;
type PlotRow = Pick<Plot, 'h3Cell' | 'districtId'> & Partial<Pick<Plot, 'name' | 'areaAcres'>>;
type PlanRow = Pick<CropPlan, 'plotId' | 'cropId' | 'variantId' | 'sowDate' | 'status'> & Partial<Pick<CropPlan, 'areaAcres' | 'costs'>>;
interface CellRow {
  days?: DaySummary[];
  hours?: HourSummary[];
  flags?: RiskFlagDoc[];
}

/** Only the bundle fields the builder needs: parsing the whole bundle costs CPU every run. */
const homeBundle = z.object({
  version: z.string(),
  variants: z.array(
    z.object({
      id: z.string(),
      durationDays: z.number().int().positive(),
      stages: z.array(z.object({ key: z.string(), fromDay: z.number(), toDay: z.number() })),
      careTemplateId: z.string().optional(),
      // D6: the projection (earnings) needs these.
      costPerAcreRs: z.number().optional(),
      typicalYieldQtlPerAcre: z.number().optional(),
    }),
  ),
  careTemplates: z
    .array(
      z.object({
        id: z.string(),
        tasks: z.array(z.object({ id: z.string(), dayOffset: z.number().int(), kind: z.string(), avoidRain: z.boolean().default(false) })),
      }),
    )
    .default([]),
  // 1.1 content (C10), all optional: without them the PLACEHOLDER defaults apply.
  commodities: z
    .array(z.object({ cropId: z.string().optional(), storable: z.boolean().default(false), perishableDays: z.number().optional(), maxStorageMonths: z.number().default(0) }))
    .optional(),
  msp: z.array(z.object({ cropId: z.string(), year: z.string(), rsPerQtl: z.number() })).optional(),
  costs: z
    .array(z.object({ cropId: z.string(), stateId: z.string().optional(), perAcreRs: z.record(z.string(), z.number()) }))
    .optional(),
  thresholds11: z
    .object({
      yieldBand: z.object({ low: z.number(), high: z.number() }),
      districtYieldClamp: z.object({ min: z.number(), max: z.number() }),
      storageRsPerQtlMonth: z.number(),
      priceRisingPct: z.number(),
      priceRisingChance: z.number(),
      sellNowFallPct: z.number(),
      health: z.object({
        perLateTask: z.number(),
        lateTaskCap: z.number(),
        riskSoon: z.number(),
        riskSevere: z.number(),
        pastDuration: z.number(),
        needsWater: z.number(),
        priceBelowCost: z.number(),
      }),
    })
    .optional(),
  schemes: z
    .array(
      z.object({
        id: z.string(),
        kind: z.string(),
        states: z.array(z.string()).default([]),
        kharifDeadline: z.string().optional(),
        rabiDeadline: z.string().optional(),
      }),
    )
    .default([]),
});
export type HomeBundle = z.infer<typeof homeBundle>;

export interface PriceNudge {
  cropId: string;
  mandi: string;
  priceRsPerQtl: number;
  changePct: number;
}

export interface HomeInput {
  farmerId: string;
  language: string;
  plots: FsDoc<PlotRow>[];
  plans: FsDoc<PlanRow>[];
  cells: Map<string, CellRow>;
  /** Approved or sent risk events whose window has not passed. */
  events: FsDoc<RiskEvent>[];
  bundle: HomeBundle;
  /** Looked up per (district, crop); undefined when there is no recent price pair. */
  nudge?: PriceNudge;
  /** D6: the farmer's state and whether a village is set (suggestions). */
  farmer?: { stateId?: string; villageId?: string };
  /** D6: care task ids done per plan (task_done logs of the last 14 days); undefined = unknown (no late penalty). */
  doneKeys?: Map<string, Set<string>>;
  /** D6: monthly forecast per crop id at the farmer's district (null = not enough data). */
  forecasts?: Map<string, PriceForecast | null>;
  today: string;
  now: Date;
}

/** Care task kind (content) → the countdown kinds on the Home card (UX 1.1 §5.1). */
const COUNTDOWN_KIND: Record<string, NextTask['kind']> = {
  spray: 'spray',
  protect: 'spray',
  feed: 'fertiliser',
  irrigate: 'irrigation',
  weed: 'weeding',
};
/** The card shows next spray, fertiliser and irrigation first. */
const COUNTDOWN_ORDER: NextTask['kind'][] = ['spray', 'fertiliser', 'irrigation', 'weeding', 'other'];
/** How far ahead the builder looks for the next task of each kind. */
export const NEXT_TASK_HORIZON_DAYS = 120;

/**
 * Pure: the next due task of each kind (today or later, rain shift applied), at most 3, spray /
 * fertiliser / irrigation first. Done tasks are not known here (that needs the logs, an extra
 * read); the app recomputes with its logs when the bundle is on the phone.
 */
export function nextTasksFor(
  tasks: { id: string; dayOffset: number; kind: string; avoidRain: boolean }[],
  sowDate: string,
  today: string,
  forecast: { date: string; rainMm: number }[],
): NextTask[] {
  const due = computeTasks({
    sowDate,
    tasks: tasks as Parameters<typeof computeTasks>[0]['tasks'],
    forecast,
    from: today,
    to: addDays(today, NEXT_TASK_HORIZON_DAYS),
  });
  const first = new Map<NextTask['kind'], string>();
  for (const t of due) {
    const kind = COUNTDOWN_KIND[t.task.kind] ?? 'other';
    if (!first.has(kind)) first.set(kind, t.due);
  }
  return COUNTDOWN_ORDER.filter((k) => first.has(k))
    .slice(0, 3)
    .map((kind) => ({ kind, dueOn: first.get(kind)! }));
}

const millis = (v: unknown): number | null => {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string') return Date.parse(v);
  if (v && typeof v === 'object' && 'seconds' in v) return Number((v as { seconds: number }).seconds) * 1000;
  return null;
};

export function isActive(f: FarmerRow, now: Date): boolean {
  if (f.deletedAt) return false;
  const at = millis(f.lastActiveAt);
  return at !== null && now.getTime() - at <= ACTIVE_DAYS * DAY_MS;
}

/** The plot whose weather the Today screen shows: that of the first running crop, else the first plot. */
function homePlot(plots: FsDoc<PlotRow>[], plans: FsDoc<PlanRow>[]): FsDoc<PlotRow> | undefined {
  const first = plans[0];
  return (first && plots.find((p) => p.id === first.data.plotId)) ?? plots[0];
}

/** Care tasks overdue by more than 2 days are counted over this window (older ones are not known: logs are read for 14 days). */
export const LATE_WINDOW_DAYS = 14;

/**
 * D6 (UX 1.1 §10A, §10): health score and harvest earnings for one running crop, and its inputs
 * to the suggestion rules (pushed onto `suggestCrops`). Pure.
 */
function cropExtras(
  input: HomeInput,
  p: FsDoc<PlanRow>,
  v: HomeBundle['variants'][number],
  tasks: HomeBundle['careTemplates'][number]['tasks'],
  plotArea: number | undefined,
  forecastDays: { date: string; rainMm: number }[],
  riskSeverity: number,
  suggestCrops: SuggestCrop[],
): { health: NonNullable<HomeDoc['crops'][number]['health']>; earnings?: HomeDoc['crops'][number]['earnings'] } {
  const { today, bundle } = input;
  const plan = p.data;
  const done = input.doneKeys?.get(p.id) ?? new Set<string>();
  const taskList = tasks as Parameters<typeof computeTasks>[0]['tasks'];
  const late = !input.doneKeys ? 0 : computeTasks({ sowDate: plan.sowDate, tasks: taskList, doneTaskKeys: done, from: addDays(today, -LATE_WINDOW_DAYS), to: addDays(today, -3) }).filter((t) => !t.done).length;
  const dueSoon = computeTasks({ sowDate: plan.sowDate, tasks: taskList, doneTaskKeys: done, forecast: forecastDays, from: today, to: addDays(today, 1) })
    .filter((t) => !t.done)
    .map((t) => ({ taskId: t.task.id, kind: t.task.kind, due: t.due }));
  const forecast = input.forecasts?.get(plan.cropId) ?? null;
  const commodity = bundle.commodities?.find((c) => c.cropId === plan.cropId);
  const area = plan.areaAcres ?? plotArea;
  const day = cropDay(plan.sowDate, today);

  let earnings: HomeDoc['crops'][number]['earnings'];
  let priceBelowCost = false;
  if (area && area > 0 && v.costPerAcreRs !== undefined && v.typicalYieldQtlPerAcre !== undefined) {
    const msp = (bundle.msp ?? []).filter((m) => m.cropId === plan.cropId).sort((a, b) => b.year.localeCompare(a.year))[0]?.rsPerQtl;
    const proj = cropProjection({
      planId: p.id,
      plan: { cropId: plan.cropId, variantId: plan.variantId, sowDate: plan.sowDate, areaAcres: area, ...(plan.costs ? { costs: plan.costs } : {}) },
      variant: { durationDays: v.durationDays, stages: v.stages as CropStage[], costPerAcreRs: v.costPerAcreRs, typicalYieldQtlPerAcre: v.typicalYieldQtlPerAcre },
      costRows: bundle.costs?.filter((r) => r.cropId === plan.cropId) as Parameters<typeof cropProjection>[0]['costRows'],
      ...(input.farmer?.stateId ? { stateId: input.farmer.stateId } : {}),
      ...(bundle.thresholds11 ? { thresholds: bundle.thresholds11 } : {}),
      forecast,
      ...(msp ? { mspRsPerQtl: msp } : {}),
      storable: commodity?.storable ?? false,
      maxStorageMonths: commodity?.maxStorageMonths ?? 0,
      today,
    });
    if (proj) {
      earnings = { lowRs: Math.max(0, proj.incomeRs.low), highRs: Math.max(0, proj.incomeRs.high), confidence: proj.confidence };
      priceBelowCost = !!forecast && proj.priceAtHarvest.mid < proj.breakEvenRsPerQtl;
    }
  }
  const needsWater = false; // D7 brings the soil-moisture data the irrigate rule needs.
  suggestCrops.push({
    planId: p.id,
    cropId: plan.cropId,
    day,
    durationDays: v.durationDays,
    forecast,
    storable: commodity?.storable ?? false,
    perishable: !!commodity?.perishableDays,
    maxStorageMonths: commodity?.maxStorageMonths ?? 0,
    tasksDue: dueSoon,
    needsWater,
  });
  const health = cropHealth(
    { lateTasks: late, ...(riskSeverity ? { riskSeverity: riskSeverity as 1 | 2 | 3 } : {}), day, durationDays: v.durationDays, needsWater, priceBelowCost },
    bundle.thresholds11 ?? SUGGEST_DEFAULTS,
  );
  return { health, ...(earnings ? { earnings } : {}) };
}

/**
 * Pure: the home document for one farmer. Typed as HomeDoc rather than Zod-parsed per farmer
 * (that was most of a run's CPU); the tests check the output against `homeDoc`.
 */
export function buildHome(input: HomeInput): HomeDoc {
  const { farmerId, plots, bundle, today, now } = input;
  const plans = input.plans.filter((p) => p.data.status === 'active').sort((a, b) => a.data.sowDate.localeCompare(b.data.sowDate));
  const plot = homePlot(plots, plans);
  const cell = plot?.data.h3Cell ?? '';
  const weather = input.cells.get(cell);
  const days = (weather?.days ?? []).filter((d) => d.date >= today).slice(0, 10);
  const flagged = (weather?.flags ?? []).some((f) => f.date >= today);

  const mine = input.events
    .filter((e) => e.data.affectedFarmerIds.includes(farmerId) && e.data.to >= today)
    .sort((a, b) => b.data.severity - a.data.severity || a.data.from.localeCompare(b.data.from));
  const top = mine[0];
  const topAlert: AlertRef | undefined = top
    ? {
        alertId: top.id,
        kind: 'risk',
        threat: top.data.threat,
        title: top.data.draft.title,
        body: riskAlertBody(top.data, input.language) as AlertRef['body'],
      }
    : undefined;

  const riskSeverity = mine.filter((e) => e.data.from <= addDays(today, 10)).reduce<number>((m, e) => Math.max(m, e.data.severity), 0);
  const suggestCrops: SuggestCrop[] = [];
  const crops = plans.flatMap((p) => {
    const v = bundle.variants.find((x) => x.id === p.data.variantId);
    if (!v) return [];
    const day = cropDay(p.data.sowDate, today);
    const stage = stageForDay(v.stages, day);
    const pl = plots.find((x) => x.id === p.data.plotId)?.data;
    const care = v.careTemplateId ? bundle.careTemplates.find((c) => c.id === v.careTemplateId) : undefined;
    const nextTasks = care ? nextTasksFor(care.tasks, p.data.sowDate, today, days) : [];
    const extra = cropExtras(input, p, v, care?.tasks ?? [], pl?.areaAcres, days, riskSeverity, suggestCrops);
    return [
      {
        planId: p.id,
        plotId: p.data.plotId,
        cropId: p.data.cropId,
        day,
        totalDays: v.durationDays,
        stageKey: stage?.key ?? v.stages[0]?.key ?? 'unknown',
        ...(pl?.name ? { plotName: pl.name.slice(0, 60) } : {}),
        ...(pl?.areaAcres && pl.areaAcres > 0 ? { areaAcres: Math.max(0.01, Math.round(pl.areaAcres * 100) / 100) } : {}),
        variantId: p.data.variantId,
        sowDate: p.data.sowDate,
        ...(nextTasks.length ? { nextTasks } : {}),
        health: extra.health,
        ...(extra.earnings ? { earnings: extra.earnings } : {}),
      },
    ];
  });
  const suggestions = buildSuggestions({
    today,
    profile: { hasVillage: !!input.farmer?.villageId, ...(input.farmer?.stateId ? { stateId: input.farmer.stateId } : {}) },
    crops: suggestCrops,
    risks: mine.map((e) => ({ id: e.id, threat: e.data.threat, from: e.data.from, to: e.data.to, severity: e.data.severity })),
    schemes: bundle.schemes.map((sc) => ({ id: sc.id, kind: sc.kind, states: sc.states, deadlines: [sc.kharifDeadline, sc.rabiDeadline].filter((d): d is string => !!d) })),
    thresholds: bundle.thresholds11 ?? SUGGEST_DEFAULTS,
  });
  const weatherNow = weatherNowFrom(weather?.hours, now);

  const home: HomeDoc = {
    farmerId,
    weather: { cell, days, risk: flagged || mine.length > 0, ...(weatherNow ? { now: weatherNow } : {}) },
    ...(topAlert ? { topAlert } : {}),
    crops,
    ...(input.nudge ? { priceNudge: input.nudge } : {}),
    ...(suggestions.length ? { suggestions } : {}),
    bundleVersion: bundle.version,
    builtAt: now,
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
  return home;
}

const qs = (n: number) => Array.from({ length: n }, () => '?').join(', ');
const minusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);

/**
 * Latest modal price of the crop in the district's mandis, and its change against the same
 * mandi about a week earlier (D1, not Firestore). Undefined without both prices.
 */
export async function priceNudge(db: D1Database, districtId: string, cropId: string, today: string): Promise<PriceNudge | undefined> {
  const commodities = CROP_COMMODITIES[cropId];
  if (!commodities?.length) return undefined;
  const markets = (await db.prepare('SELECT market FROM mandi_map WHERE district_id = ?').bind(districtId).all<{ market: string }>()).results.map((r) => r.market);
  if (!markets.length) return undefined;
  const rows = (
    await db
      .prepare(`SELECT market, date, modal FROM mandi_prices WHERE market IN (${qs(markets.length)}) AND commodity IN (${qs(commodities.length)}) AND date >= ? ORDER BY date DESC`)
      .bind(...markets, ...commodities, minusDays(today, 21))
      .all<{ market: string; date: string; modal: number }>()
  ).results;
  const latest = rows[0];
  if (!latest || !(latest.modal > 0)) return undefined;
  const weekBefore = minusDays(latest.date, 7);
  const prev = rows.find((r) => r.market === latest.market && r.date <= weekBefore && r.modal > 0);
  if (!prev) return undefined;
  return {
    cropId,
    mandi: latest.market,
    priceRsPerQtl: Math.round(latest.modal),
    changePct: Math.round(((latest.modal - prev.modal) / prev.modal) * 1000) / 10,
  };
}

async function loadBundle(env: Env): Promise<HomeBundle> {
  const raw = await env.KV.get(CONTENT_BUNDLE_KEY);
  if (!raw) throw new Error('content bundle missing in KV');
  return homeBundle.parse(JSON.parse(raw));
}

/** The farmer id a subcollection document belongs to: `farmers/{id}/...`. */
const ownerOf = (d: FsDoc) => d.path.split('/')[1]!;

function groupByOwner<T>(docs: FsDoc<T>[]): Map<string, FsDoc<T>[]> {
  const m = new Map<string, FsDoc<T>[]>();
  for (const d of docs) {
    const k = ownerOf(d as FsDoc);
    m.set(k, [...(m.get(k) ?? []), d]);
  }
  return m;
}

interface Context {
  env: Env;
  fs: Firestore;
  bundle: HomeBundle;
  events: FsDoc<RiskEvent>[];
  nudges: Map<string, Promise<PriceNudge | undefined>>;
  /** One forecast per (LGD district, crop) per run (KV cache, D1 on a miss). */
  forecasts: Map<string, Promise<PriceForecast | null>>;
  today: string;
  now: Date;
}

async function openEvents(fs: Firestore, today: string): Promise<FsDoc<RiskEvent>[]> {
  const list = await fs.query<RiskEvent>('riskEvents', { where: [['status', 'IN', ['approved', 'sent']]], limit: 100 });
  return list.filter((e) => e.data.to >= today);
}

/** Builds and writes the homes of the given farmers (ids sorted ascending). Returns how many were written. */
async function buildFor(ctx: Context, farmers: FsDoc<FarmerRow>[]): Promise<number> {
  const active = farmers.filter((f) => isActive(f.data, ctx.now));
  if (!active.length) return 0;
  const first = active[0]!.id;
  const last = active[active.length - 1]!.id;
  // Names compare segment by segment, so every subcollection doc of farmers first..last sorts
  // after `farmers/first` and before `farmers/last/\uf8ff/\uf8ff`.
  const range: Where[] = [
    ['__name__', 'GREATER_THAN_OR_EQUAL', docRef(`farmers/${first}`)],
    ['__name__', 'LESS_THAN', docRef(`farmers/${last}/\uf8ff/\uf8ff`)],
  ];
  const [plots, plans, logs] = await Promise.all([
    ctx.fs.query<PlotRow>('plots', { allDescendants: true, where: range, select: ['h3Cell', 'districtId', 'name', 'areaAcres'] }),
    ctx.fs.query<PlanRow>('cropPlans', {
      allDescendants: true,
      where: [['status', 'EQUAL', 'active'], ...range],
      select: ['plotId', 'cropId', 'variantId', 'sowDate', 'status', 'areaAcres', 'costs'],
    }),
    // D6: care tasks done in the last 14 days, for the health score's late tasks and "due today".
    // Reads ≈ the batch's recent task_done logs (a few per farmer); index: logs (kind, date), collection group.
    ctx.fs
      .query<{ planId: string; taskKey: string }>('logs', {
        allDescendants: true,
        where: [['kind', 'EQUAL', 'task_done'], ['date', 'GREATER_THAN_OR_EQUAL', addDays(ctx.today, -LATE_WINDOW_DAYS - 7)], ...range],
        select: ['planId', 'taskKey'],
      })
      .catch(() => null),
  ]);
  // No logs (query failed, e.g. index not deployed yet): late tasks unknown, so no penalty.
  const doneKeys = logs ? new Map<string, Set<string>>() : undefined;
  if (logs && doneKeys) for (const l of logs) (doneKeys.get(l.data.planId) ?? doneKeys.set(l.data.planId, new Set()).get(l.data.planId)!).add(l.data.taskKey);
  const plotsBy = groupByOwner(plots);
  const plansBy = groupByOwner(plans);

  const cellIds = [...new Set(plots.map((p) => p.data.h3Cell).filter(Boolean))];
  const cells = new Map((await ctx.fs.getMany<CellRow>(cellIds.map((c) => `weatherCells/${c}`))).map((d) => [d.id, d.data]));

  const writes: { path: string; data: Record<string, unknown> }[] = [];
  for (const f of active) {
    const myPlots = plotsBy.get(f.id) ?? [];
    const myPlans = (plansBy.get(f.id) ?? []).sort((a, b) => a.data.sowDate.localeCompare(b.data.sowDate));
    const crop = myPlans[0];
    const district = (crop && myPlots.find((p) => p.id === crop.data.plotId)?.data.districtId) ?? f.data.districtId;
    let nudge: PriceNudge | undefined;
    if (crop && district) {
      const key = `${district}|${crop.data.cropId}`;
      if (!ctx.nudges.has(key)) ctx.nudges.set(key, priceNudge(ctx.env.DB, district, crop.data.cropId, ctx.today).catch(() => undefined));
      nudge = await ctx.nudges.get(key);
    }
    const lgd = district ? (lgdCode.safeParse(district).success ? district : AGMARK_DISTRICTS.content[district]) : undefined;
    const forecasts = new Map<string, PriceForecast | null>();
    for (const cropId of new Set(myPlans.map((pl) => pl.data.cropId))) {
      const names = CROP_COMMODITIES[cropId];
      if (!lgd || !names?.length) continue;
      const key = `${lgd}|${cropId}`;
      if (!ctx.forecasts.has(key)) {
        ctx.forecasts.set(
          key,
          cachedForecast(ctx.env, { district: lgd, commodity: cropId, granularity: 'month' }, names, ctx.today).then(
            (r) => r.forecast,
            () => null,
          ),
        );
      }
      forecasts.set(cropId, await ctx.forecasts.get(key)!);
    }
    const home = buildHome({
      farmerId: f.id,
      farmer: { ...(f.data.stateId ? { stateId: f.data.stateId } : {}), ...(f.data.villageId ? { villageId: f.data.villageId } : {}) },
      ...(doneKeys ? { doneKeys } : {}),
      forecasts,
      language: f.data.language ?? 'hi',
      plots: myPlots,
      plans: myPlans,
      cells,
      events: ctx.events,
      bundle: ctx.bundle,
      ...(nudge ? { nudge } : {}),
      today: ctx.today,
      now: ctx.now,
    });
    writes.push({ path: path.home(f.id), data: home as unknown as Record<string, unknown> });
  }
  await ctx.fs.commit(writes);
  return writes.length;
}

export interface HomeRunResult {
  scanned: number;
  written: number;
  /** True when the pass reached the last farmer. */
  done: boolean;
}

/**
 * One homeBuilder run. `start: true` begins a new pass (the 06:00 cron); otherwise it continues
 * an unfinished pass and does nothing when there is none.
 */
export async function runHomeBuilder(
  env: Env,
  opts: { start?: boolean; fs?: Firestore; batchSize?: number; batches?: number; today?: string; now?: Date } = {},
): Promise<HomeRunResult> {
  const fs = opts.fs ?? firestore(env);
  const saved = await env.KV.get(HOME_CURSOR_KEY);
  if (!opts.start && saved === null) return { scanned: 0, written: 0, done: true };
  let cursor = opts.start ? '' : (saved ?? '');
  const now = opts.now ?? new Date();
  const today = opts.today ?? istToday();
  const startedAt = now.toISOString();
  const ctx: Context = { env, fs, bundle: await loadBundle(env), events: await openEvents(fs, today), nudges: new Map(), forecasts: new Map(), today, now };
  const size = opts.batchSize ?? FARMERS_PER_BATCH;
  const res: HomeRunResult = { scanned: 0, written: 0, done: false };

  for (let i = 0; i < (opts.batches ?? BATCHES_PER_RUN); i++) {
    const page = await fs.query<FarmerRow>('farmers', {
      orderBy: [['__name__', 'ASCENDING']],
      select: ['language', 'districtId', 'lastActiveAt', 'deletedAt', 'stateId', 'villageId'],
      limit: size,
      ...(cursor ? { startAfter: `farmers/${cursor}` } : {}),
    });
    res.scanned += page.length;
    res.written += await buildFor(ctx, page);
    if (page.length < size) {
      res.done = true;
      break;
    }
    cursor = page[page.length - 1]!.id;
  }

  if (res.done) await env.KV.delete(HOME_CURSOR_KEY);
  // A KV write only when the cursor moved (KV free plan: 1,000 writes a day).
  else if (cursor !== saved) await env.KV.put(HOME_CURSOR_KEY, cursor);
  await env.DB.prepare('INSERT OR REPLACE INTO job_runs (job, started_at, finished_at, ok, notes) VALUES (?, ?, ?, ?, ?)')
    .bind('homeBuilder', startedAt, new Date().toISOString(), 1, JSON.stringify(res))
    .run();
  return res;
}

/** Rebuilds one farmer's home now (after plan approval, crop start or risk approval). */
export async function rebuildHome(env: Env, farmerId: string, fs: Firestore = firestore(env)): Promise<boolean> {
  const today = istToday();
  const now = new Date();
  const f = await fs.get<FarmerRow>(path.farmer(farmerId));
  if (!f || f.data.deletedAt) return false;
  const ctx: Context = { env, fs, bundle: await loadBundle(env), events: await openEvents(fs, today), nudges: new Map(), forecasts: new Map(), today, now };
  // A rebuild on demand counts as activity, so the farmer stays in the daily pass.
  return (await buildFor(ctx, [{ ...f, data: { ...f.data, lastActiveAt: now } }])) === 1;
}

/**
 * After a risk approval: puts the event on the affected farmers' existing homes (topAlert and
 * weather.risk) in one commit, instead of rebuilding each home. Farmers without a home yet get it
 * on the next pass. Cost: 2 batchGets (farmers, homes) + 1 commit, for up to 300 farmers.
 */
export const RISK_PATCH_MAX = 300;
export async function patchHomesWithRisk(fs: Firestore, eventId: string): Promise<number> {
  const ev = await fs.get<RiskEvent>(`riskEvents/${eventId}`);
  if (!ev) return 0;
  const ids = ev.data.affectedFarmerIds.slice(0, RISK_PATCH_MAX);
  if (!ids.length) return 0;
  const [farmers, homes] = await Promise.all([
    fs.getMany<Pick<Farmer, 'language'>>(ids.map((id) => path.farmer(id))),
    fs.getMany<Pick<HomeDoc, 'topAlert'>>(ids.map((id) => path.home(id))),
  ]);
  const lang = new Map(farmers.map((f) => [f.id, f.data.language ?? 'hi']));
  const now = new Date();
  const writes = homes.map((h) => {
    const topAlert: AlertRef = {
      alertId: ev.id,
      kind: 'risk',
      threat: ev.data.threat,
      title: ev.data.draft.title,
      body: riskAlertBody(ev.data, lang.get(h.id) ?? 'hi') as AlertRef['body'],
    };
    return {
      path: path.home(h.id),
      data: { topAlert, weather: { risk: true }, updatedAt: now },
      mask: ['topAlert', 'weather.risk', 'updatedAt'],
      mustExist: true,
    };
  });
  await fs.commit(writes);
  return writes.length;
}
