import { addDays, healthBand, suggestionId, type CropHealth, type PriceForecast, type Suggestion, type SuggestionKind, type Thresholds11 } from '@anvaddya/shared';

/**
 * UX 1.1 §10A crop health and §11 suggestions, run by homeBuilder so Home stays at one read.
 * Pure. Thresholds come from content `thresholds11` once published (C10); until then these
 * PLACEHOLDER values apply.
 */

/** PLACEHOLDER — founder to verify. Percentages are in %, chances 0–1. */
export const SUGGEST_DEFAULTS: Pick<Thresholds11, 'priceRisingPct' | 'priceRisingChance' | 'sellNowFallPct' | 'storageRsPerQtlMonth' | 'health'> = {
  priceRisingPct: 8,
  priceRisingChance: 0.6,
  sellNowFallPct: 5,
  storageRsPerQtlMonth: 20,
  health: { perLateTask: 8, lateTaskCap: 40, riskSoon: 15, riskSevere: 25, pastDuration: 10, needsWater: 10, priceBelowCost: 5 },
};
export type SuggestThresholds = typeof SUGGEST_DEFAULTS;

export const MAX_SUGGESTIONS = 6;
export const MIN_PRICE_YEARS = 3;
export const SCHEME_DAYS = 21;
export const NEXT_CROP_DAYS = 30;
export const RISK_DAYS = 10;

// ---------------------------------------------------------------- health (§10A)

export interface HealthInput {
  /** Care tasks overdue by more than 2 days and not done. */
  lateTasks: number;
  /** Worst approved risk event for this farmer in the next 10 days. */
  riskSeverity?: 1 | 2 | 3;
  day: number;
  durationDays: number;
  /** The `irrigate` rule fired for this plan. */
  needsWater: boolean;
  /** Harvest-month forecast mid below the break-even price. */
  priceBelowCost: boolean;
}

export function cropHealth(i: HealthInput, t: SuggestThresholds = SUGGEST_DEFAULTS): CropHealth {
  const w = t.health;
  const hits: { reason: CropHealth['reasons'][number]; points: number }[] = [];
  if (i.lateTasks > 0) hits.push({ reason: 'tasks_late', points: Math.min(w.lateTaskCap, w.perLateTask * i.lateTasks) });
  if (i.riskSeverity === 3) hits.push({ reason: 'risk_severe', points: w.riskSevere });
  else if (i.riskSeverity) hits.push({ reason: 'risk_soon', points: w.riskSoon });
  if (i.day > i.durationDays * 1.2) hits.push({ reason: 'past_duration', points: w.pastDuration });
  if (i.needsWater) hits.push({ reason: 'needs_water', points: w.needsWater });
  if (i.priceBelowCost) hits.push({ reason: 'price_below_cost', points: w.priceBelowCost });
  const score = Math.max(0, Math.min(100, Math.round(100 - hits.reduce((a, h) => a + h.points, 0))));
  const reasons = hits.length ? hits.sort((a, b) => b.points - a.points).slice(0, 3).map((h) => h.reason) : (['on_schedule'] as const);
  return { score, band: healthBand(score), reasons: [...reasons] };
}

// ---------------------------------------------------------------- suggestions (§11)

export interface SuggestCrop {
  planId: string;
  cropId: string;
  day: number;
  durationDays: number;
  /** Monthly forecast at the farmer's district; price rules need ≥ 3 years. */
  forecast?: PriceForecast | null;
  storable: boolean;
  perishable: boolean;
  maxStorageMonths: number;
  /** Harvest logged (storable crops can then be held). */
  harvested?: boolean;
  /** Undone care tasks due today or tomorrow. */
  tasksDue: { taskId: string; kind: string; due: string }[];
  /** Water-sensitive stage and dry soil (D7 data); false until that data exists. */
  needsWater: boolean;
}

export interface SuggestInput {
  today: string;
  profile: { hasVillage: boolean; stateId?: string };
  crops: SuggestCrop[];
  risks: { id: string; threat: string; from: string; to: string; severity: number }[];
  schemes: { id: string; kind: string; states: string[]; deadlines: string[] }[];
  thresholds?: SuggestThresholds;
}

const BASE: Record<SuggestionKind, number> = {
  weather_prep: 80,
  task_due: 70,
  sell_now: 65,
  insurance_deadline: 60,
  price_rising: 55,
  hold: 55,
  irrigate: 50,
  scheme: 45,
  next_crop: 40,
  add_crop: 35,
  complete_profile: 30,
};
const PRICE_KINDS = new Set<SuggestionKind>(['price_rising', 'hold', 'sell_now']);
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** base(kind) + urgency (sooner = more, up to +10) + money at stake (log-scaled, up to +10). */
export function priority(kind: SuggestionKind, daysLeft?: number, rupees?: number): number {
  const urgency = daysLeft === undefined ? 0 : Math.max(0, 10 - Math.max(0, daysLeft));
  const money = rupees && rupees > 0 ? Math.min(10, Math.round(Math.log10(rupees + 1) * 2)) : 0;
  return Math.max(1, Math.min(100, BASE[kind] + urgency + money));
}

function make(
  kind: SuggestionKind,
  key: string,
  params: Suggestion['params'],
  expiresOn: string,
  opts: { planId?: string; route?: string; daysLeft?: number; rupees?: number } = {},
): Suggestion {
  return {
    id: suggestionId(kind, opts.planId, key),
    kind,
    priority: priority(kind, opts.daysLeft, opts.rupees),
    ...(opts.planId ? { planId: opts.planId } : {}),
    titleKey: `suggest.${kind}.title`,
    bodyKey: `suggest.${kind}.body`,
    params,
    ...(opts.route ? { action: { route: opts.route, label: `suggest.${kind}.action` } } : {}),
    expiresOn,
  };
}

/** Price rules for one crop; never with fewer than 3 years of data. */
function priceRules(c: SuggestCrop, today: string, t: SuggestThresholds): Suggestion[] {
  const f = c.forecast;
  if (!f || f.granularity !== 'month' || f.yearsUsed < MIN_PRICE_YEARS || !f.points.length) return [];
  const out: Suggestion[] = [];
  const week = addDays(today, 7);
  const next = f.points[0]!;
  const toHarvest = c.durationDays - c.day;
  const best = f.bestPeriod ? f.points.find((p) => p.period === f.bestPeriod) : undefined;

  // sell_now: perishable near harvest, or the next month falls > 5%, or today is at/above the band's top.
  const falling = next.mid <= f.lastPrice * (1 - t.sellNowFallPct / 100);
  const high = f.lastPrice >= next.p90;
  if ((c.harvested || toHarvest <= 14) && (c.perishable || falling || high)) {
    out.push(make('sell_now', c.cropId, { crop: c.cropId, price: f.lastPrice }, week, { planId: c.planId, route: '/mandi', rupees: Math.max(0, f.lastPrice - next.mid) }));
  }
  // hold: harvested storable crop, best month within storage, gain above the storage cost.
  if (c.harvested && c.storable && best && !c.perishable) {
    const k = f.points.indexOf(best) + 1;
    const gain = best.mid - f.lastPrice - t.storageRsPerQtlMonth * k;
    if (k <= c.maxStorageMonths && gain > 0) {
      out.push(make('hold', c.cropId, { crop: c.cropId, month: best.period, gain: Math.round(gain) }, week, { planId: c.planId, route: '/mandi', rupees: gain }));
    }
  }
  // price_rising: a crop growing now (or harvested within 60 days), best month ≥ +8% with ≥ 60% of years up.
  if (best) {
    const pct = (best.mid / f.lastPrice - 1) * 100;
    const chance = f.upChance?.[best.period] ?? 0;
    if (pct >= t.priceRisingPct && chance >= t.priceRisingChance) {
      out.push(make('price_rising', c.cropId, { crop: c.cropId, month: best.period, pct: Math.round(pct) }, week, { planId: c.planId, route: '/mandi', rupees: best.mid - f.lastPrice }));
    }
  }
  return out;
}

export function buildSuggestions(i: SuggestInput): Suggestion[] {
  const t = i.thresholds ?? SUGGEST_DEFAULTS;
  const { today } = i;
  const all: Suggestion[] = [];

  for (const c of i.crops) {
    all.push(...priceRules(c, today, t));
    const task = [...c.tasksDue].sort((a, b) => a.due.localeCompare(b.due))[0];
    if (task) {
      const when = task.due === today ? 'today' : 'tomorrow';
      all.push(make('task_due', task.taskId, { crop: c.cropId, task: task.kind, when }, task.due, { planId: c.planId, route: `/crop/${c.planId}`, daysLeft: days(today, task.due) }));
    }
    if (c.needsWater) all.push(make('irrigate', 'water', { crop: c.cropId }, addDays(today, 3), { planId: c.planId, route: `/crop/${c.planId}`, daysLeft: 2 }));
    const left = c.durationDays - c.day;
    if (left >= 0 && left <= NEXT_CROP_DAYS) all.push(make('next_crop', 'next', { crop: c.cropId, days: left }, addDays(today, left), { planId: c.planId, route: '/plan', daysLeft: left }));
  }

  const risk = i.risks.filter((r) => r.to >= today && days(today, r.from) <= RISK_DAYS).sort((a, b) => b.severity - a.severity || a.from.localeCompare(b.from))[0];
  if (risk) all.push(make('weather_prep', risk.id, { threat: risk.threat, from: risk.from, to: risk.to }, risk.to, { route: '/weather', daysLeft: Math.max(0, days(today, risk.from)) }));

  if (i.crops.length) {
    for (const s of i.schemes) {
      if (s.states.length && (!i.profile.stateId || !s.states.includes(i.profile.stateId))) continue;
      const deadline = s.deadlines.filter((d) => d >= today && days(today, d) <= SCHEME_DAYS).sort()[0];
      if (!deadline) continue;
      const kind: SuggestionKind = s.kind === 'insurance' ? 'insurance_deadline' : 'scheme';
      all.push(make(kind, s.id, { scheme: s.id, date: deadline }, deadline, { route: kind === 'insurance_deadline' ? '/insurance' : '/schemes', daysLeft: days(today, deadline) }));
    }
  }
  if (!i.profile.hasVillage) all.push(make('complete_profile', 'village', {}, addDays(today, 7), { route: '/profile-edit' }));
  if (!i.crops.length) all.push(make('add_crop', 'crop', {}, addDays(today, 7), { route: '/plan' }));

  return rank(all);
}

/** Highest priority first; one per id; at most one price suggestion per crop; at most 6. */
export function rank(list: Suggestion[]): Suggestion[] {
  const sorted = [...list].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const ids = new Set<string>();
  const priced = new Set<string>();
  const out: Suggestion[] = [];
  for (const s of sorted) {
    if (ids.has(s.id)) continue;
    if (PRICE_KINDS.has(s.kind)) {
      const crop = String(s.params.crop);
      if (priced.has(crop)) continue;
      priced.add(crop);
    }
    ids.add(s.id);
    out.push(s);
    if (out.length === MAX_SUGGESTIONS) break;
  }
  return out;
}
