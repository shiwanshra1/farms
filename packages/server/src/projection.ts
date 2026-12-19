import {
  COST_ITEMS,
  addDays,
  cropDay,
  type CostItem,
  type CostRow,
  type CropPlan,
  type CropProjection,
  type CropRegionVariant,
  type PriceForecast,
  type Thresholds11,
} from '@anvaddya/shared';

/**
 * UX 1.1 §10: growth, investment, output and return for one crop plan. Pure; the Worker gathers
 * the inputs. Ranges, never one number; not a promise. Content values are PLACEHOLDERs until the
 * founder verifies them, so `placeholder` stays true while any of them is used.
 */

/** PLACEHOLDER — founder to verify (content `thresholds11` replaces these once published, C10). */
export const PROJECTION_DEFAULTS = {
  yieldBand: { low: 0.8, high: 1.15 },
  districtYieldClamp: { min: 0.6, max: 1.4 },
  storageRsPerQtlMonth: 20,
  harvestSpreadDays: 7,
  fallbackBandPct: 0.12,
} as const;

export interface ProjectionInput {
  planId: string;
  plan: Pick<CropPlan, 'cropId' | 'variantId' | 'sowDate' | 'areaAcres' | 'costs'>;
  variant: Pick<CropRegionVariant, 'durationDays' | 'stages' | 'costPerAcreRs' | 'typicalYieldQtlPerAcre'>;
  /** Content cost rows for this crop (state row first, then the all-states row). */
  costRows?: CostRow[];
  stateId?: string;
  thresholds?: Pick<Thresholds11, 'yieldBand' | 'districtYieldClamp' | 'storageRsPerQtlMonth'>;
  /** District yield factor (dataset 3); 1 when unknown. */
  districtYieldFactor?: number;
  /** Monthly forecast at the farmer's district (§9). */
  forecast?: PriceForecast | null;
  /** Median price in the harvest calendar month over the last 3 years, when the forecast does not reach it. */
  sameMonthMedianRs?: number;
  mspRsPerQtl?: number;
  storable?: boolean;
  maxStorageMonths?: number;
  today: string;
}

const R = (x: number) => Math.round(x);

function investment(i: ProjectionInput): CropProjection['investment'] & { fromFarmer: boolean } {
  const own = i.plan.costs ?? {};
  const hasOwn = Object.values(own).some((v) => v !== undefined);
  const stateRow = i.costRows?.find((r) => r.cropId === i.plan.cropId && r.stateId && r.stateId === i.stateId);
  const allRow = i.costRows?.find((r) => r.cropId === i.plan.cropId && !r.stateId);
  const row = stateRow ?? allRow;
  const items: CropProjection['investment']['items'] = [];
  for (const item of COST_ITEMS as readonly CostItem[]) {
    const mine = own[item];
    if (mine !== undefined) items.push({ item, rs: R(mine), source: 'farmer' });
    else if (row?.perAcreRs[item] !== undefined) items.push({ item, rs: R(row.perAcreRs[item]! * i.plan.areaAcres), source: stateRow ? 'state_avg' : 'content_default' });
  }
  if (!items.length) items.push({ item: 'other', rs: R(i.variant.costPerAcreRs * i.plan.areaAcres), source: 'content_default' });
  return { totalRs: items.reduce((a, b) => a + b.rs, 0), items, fromFarmer: hasOwn };
}

function growth(i: ProjectionInput): CropProjection['growth'] {
  const { sowDate } = i.plan;
  const stages = i.variant.stages.map((s) => ({ key: s.key, from: addDays(sowDate, s.fromDay), to: addDays(sowDate, s.toDay) }));
  const day = cropDay(sowDate, i.today);
  const cur =
    i.variant.stages.find((s) => day >= s.fromDay && day <= s.toDay) ??
    (day < (i.variant.stages[0]?.fromDay ?? 0) ? i.variant.stages[0] : i.variant.stages.at(-1));
  const end = addDays(sowDate, i.variant.durationDays);
  return {
    stages,
    harvestFrom: addDays(end, -PROJECTION_DEFAULTS.harvestSpreadDays),
    harvestTo: addDays(end, PROJECTION_DEFAULTS.harvestSpreadDays),
    stageKey: cur?.key ?? '',
    progressPct: Math.min(100, Math.max(0, Math.round((day / i.variant.durationDays) * 100))),
  };
}

/** Null when there is no price at all (no forecast point, no same-month history, no MSP). */
export function cropProjection(i: ProjectionInput): CropProjection | null {
  const t = i.thresholds ?? PROJECTION_DEFAULTS;
  const g = growth(i);
  const harvestMonth = g.harvestFrom.slice(0, 7);
  const fc = i.forecast?.granularity === 'month' ? i.forecast : null;
  const point = fc?.points.find((p) => p.period === harvestMonth);
  let price: CropProjection['priceAtHarvest'] | null = point ? { low: point.p10, mid: point.mid, high: point.p90 } : null;
  const base = !price ? (i.sameMonthMedianRs ?? i.mspRsPerQtl) : undefined;
  if (!price && base) {
    const w = PROJECTION_DEFAULTS.fallbackBandPct;
    price = { low: R(base * (1 - w)), mid: R(base), high: R(base * (1 + w)) };
  }
  if (!price) return null;

  const inv = investment(i);
  const factor = Math.min(t.districtYieldClamp.max, Math.max(t.districtYieldClamp.min, i.districtYieldFactor ?? 1));
  const mid = i.variant.typicalYieldQtlPerAcre * factor * i.plan.areaAcres;
  const yieldQtl = { low: Math.round(mid * t.yieldBand.low * 10) / 10, mid: Math.round(mid * 10) / 10, high: Math.round(mid * t.yieldBand.high * 10) / 10 };
  const incomeRs = { low: R(yieldQtl.low * price.low), mid: R(yieldQtl.mid * price.mid), high: R(yieldQtl.high * price.high) };
  const profitRs = { low: incomeRs.low - inv.totalRs, mid: incomeRs.mid - inv.totalRs, high: incomeRs.high - inv.totalRs };

  let bestSell: CropProjection['bestSell'];
  const months = i.storable ? (i.maxStorageMonths ?? 0) : 0;
  if (fc && point && months > 0) {
    const at = fc.points.findIndex((p) => p.period === harvestMonth);
    let best = { month: harvestMonth, extra: 0 };
    for (let k = 1; k <= months && at + k < fc.points.length; k++) {
      const p = fc.points[at + k]!;
      const extra = p.mid - point.mid - t.storageRsPerQtlMonth * k;
      if (extra > best.extra) best = { month: p.period, extra };
    }
    if (best.extra > 0) bestSell = { month: best.month, extraRsPerQtl: R(best.extra), extraPct: Math.round((best.extra / point.mid) * 1000) / 10 };
  }

  const years = fc?.yearsUsed ?? 0;
  const confidence: CropProjection['confidence'] = years >= 5 && inv.fromFarmer ? 'high' : years >= 3 ? 'medium' : 'low';
  return {
    planId: i.planId,
    cropId: i.plan.cropId,
    variantId: i.plan.variantId,
    areaAcres: i.plan.areaAcres,
    growth: g,
    investment: { totalRs: inv.totalRs, items: inv.items },
    yieldQtl,
    priceAtHarvest: price,
    ...(i.mspRsPerQtl ? { mspRsPerQtl: i.mspRsPerQtl } : {}),
    incomeRs,
    profitRs,
    breakEvenRsPerQtl: yieldQtl.mid > 0 ? R(inv.totalRs / yieldQtl.mid) : 0,
    roiPct: inv.totalRs > 0 ? Math.round((profitRs.mid / inv.totalRs) * 1000) / 10 : 0,
    ...(bestSell ? { bestSell } : {}),
    confidence,
    // Variants, costs and thresholds are all content PLACEHOLDERs until the founder verifies them.
    placeholder: true,
    ...(fc ? { forecastMethod: fc.method } : {}),
  };
}

/** A24: which "My actual costs" item an action log's chip spends on. */
export const ACTION_COST_ITEM: Record<string, CostItem> = {
  sowing: 'seed',
  irrigation: 'irrigation',
  fertiliser: 'fertiliser',
  spray: 'plant_protection',
  weeding: 'labour',
  other: 'other',
};

/**
 * A24: the costs the farmer logged with actions (§8.1), added up per item, merged under the items
 * they typed in "My actual costs" (a typed item wins: it is their total for that item).
 */
export function costsWithLogs(
  typed: Partial<Record<CostItem, number>> | undefined,
  logs: { kind?: unknown; chip?: unknown; costRs?: unknown; deletedAt?: unknown }[],
): Partial<Record<CostItem, number>> | undefined {
  const logged: Partial<Record<CostItem, number>> = {};
  for (const l of logs) {
    if (l.kind !== 'action' || l.deletedAt || typeof l.costRs !== 'number' || l.costRs <= 0) continue;
    const item = ACTION_COST_ITEM[typeof l.chip === 'string' ? l.chip : 'other'] ?? 'other';
    logged[item] = (logged[item] ?? 0) + Math.round(l.costRs);
  }
  const out = { ...logged, ...(typed ?? {}) };
  return Object.keys(out).length ? out : undefined;
}
