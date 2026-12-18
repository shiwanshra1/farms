import { cropPlan, recommendation, type Combo, type LayoutPattern, type RankedCrop } from '@anvaddya/shared';
import type { z } from 'zod';

const recFields = recommendation.omit({ createdAt: true, updatedAt: true });
export type Rec = z.infer<typeof recFields> & { id: string; createdMs: number };

/** Parses a recommendations doc read from Firestore; null if it does not fit the shared schema. */
export function parseRec(id: string, raw: Record<string, unknown>, createdMs: number): Rec | null {
  const r = recFields.safeParse(raw);
  return r.success ? { ...r.data, id, createdMs } : null;
}

export type PlanState = 'none' | 'pending' | 'ready' | 'rejected';

/** F15: what to show for the newest recommendation of a plot. */
export function planState(rec: Rec | null): PlanState {
  if (!rec) return 'none';
  if (rec.status === 'approved' || rec.status === 'sent') return 'ready';
  if (rec.status === 'rejected') return 'rejected';
  return 'pending';
}

export function newest(recs: Rec[]): Rec | null {
  return recs.reduce<Rec | null>((a, r) => (!a || r.createdMs > a.createdMs ? r : a), null);
}

/** Cards in the order the engine ranked them; the suggested mix first. */
export function cards(rec: Rec): RankedCrop[] {
  const inMix = new Set(rec.mix.map((m) => m.variantId));
  return [...rec.ranked].sort(
    (a, b) => Number(inMix.has(b.variantId)) - Number(inMix.has(a.variantId)),
  );
}

/** The reasons as i18n keys, most telling first: risks and water before soil and margin. */
export function reasonKeys(reasons: string[]): string[] {
  const rank = (r: string) =>
    r.startsWith('risk_') && r !== 'risk_low'
      ? 0
      : r.startsWith('water')
        ? 1
        : r === 'failed_before' || r === 'rotation'
          ? 2
          : 3;
  return [...reasons].sort((a, b) => rank(a) - rank(b)).map((r) => `plan.reason_${r}`);
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** F17: split the plot by shares (from the suggested mix, else equal); always sums to the plot. */
export function splitArea(total: number, shares: number[]): number[] {
  if (!shares.length) return [];
  const sum = shares.reduce((a, b) => a + b, 0);
  const norm = sum > 0 ? shares.map((s) => s / sum) : shares.map(() => 1 / shares.length);
  const areas = norm.map((s) => r2(total * s));
  areas[areas.length - 1] = r2(total - areas.slice(0, -1).reduce((a, b) => a + b, 0));
  return areas;
}

export const AREA_STEP = 0.1;
export const MIN_AREA = 0.1;

/** F17: change one crop's area by `delta`, taking it from (or giving it to) the others; sum stays. */
export function adjustArea(areas: number[], i: number, delta: number, total: number): number[] {
  if (areas.length < 2) return [r2(total)];
  const others = areas.map((_, j) => j).filter((j) => j !== i);
  const room =
    delta > 0
      ? others.reduce((n, j) => n + Math.max(0, areas[j]! - MIN_AREA), 0)
      : areas[i]! - MIN_AREA;
  const d = Math.sign(delta) * Math.min(Math.abs(delta), Math.max(0, room));
  if (d === 0) return areas;
  const out = [...areas];
  out[i] = r2(out[i]! + d);
  let left = d;
  // Take from the largest other crop first (give back to the smallest).
  const order = [...others].sort((a, b) => (d > 0 ? areas[b]! - areas[a]! : areas[a]! - areas[b]!));
  for (const j of order) {
    if (Math.abs(left) < 1e-9) break;
    const can = d > 0 ? Math.min(left, out[j]! - MIN_AREA) : left;
    out[j] = r2(out[j]! - can);
    left = r2(left - can);
  }
  // Rounding: the last other crop absorbs any cent left over.
  const fix = r2(total - out.reduce((a, b) => a + b, 0));
  if (fix !== 0) out[others[others.length - 1]!] = r2(out[others[others.length - 1]!]! + fix);
  return out;
}

const cropPlanFields = cropPlan.omit({ createdAt: true, updatedAt: true });
export type CropPlanDoc = z.infer<typeof cropPlanFields>;

/** F17: one active crop plan per chosen crop, validated with the shared schema. */
export function cropPlanDocs(
  plotId: string,
  picks: {
    cropId: string;
    variantId: string;
    areaAcres: number;
    /** A23: where this crop sits in the plot's layout. */
    layout?: { pattern: LayoutPattern; share: number; plantCount?: number };
  }[],
  sowDate: string,
  contentVersion: string,
  recommendationId: string | undefined,
  comboId?: string,
): CropPlanDoc[] {
  return picks.map((p) =>
    cropPlanFields.parse({
      plotId,
      cropId: p.cropId,
      variantId: p.variantId,
      contentVersion,
      sowDate,
      areaAcres: p.areaAcres,
      status: 'active',
      ...(recommendationId ? { recommendationId } : {}),
      ...(comboId ? { comboId } : {}),
      ...(p.layout ? { layout: p.layout } : {}),
      schemaVersion: 1,
    }),
  );
}

/** Adds days to an ISO calendar date. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- A22 plan tabs (§7.1–7.4)

export const PLAN_TABS = ['best', 'better', 'quick', 'combos'] as const;
export type PlanTab = (typeof PLAN_TABS)[number];

/**
 * "Better than your choice": the stored alternatives with how much more they earn per acre after
 * risk than the farmer's own crop. A crop that does not earn more is never shown (§7.2).
 */
export function betterRows(rec: Rec): { crop: RankedCrop; gainPerAcre: number }[] {
  if (!rec.named) return [];
  const own = rec.ranked
    .filter((r) => r.cropId === rec.named && r.riskAdjustedProfit !== undefined)
    .map((r) => r.riskAdjustedProfit!);
  if (!own.length) return [];
  const base = Math.max(...own);
  return (rec.alternatives ?? [])
    .filter((a) => a.riskAdjustedProfit !== undefined && a.riskAdjustedProfit > base)
    .map((a) => ({ crop: a, gainPerAcre: a.riskAdjustedProfit! - base }));
}

/** Harvest month (YYYY-MM) from the sowing date and the variant's duration. */
export function harvestMonth(sowDate: string, durationDays: number | undefined): string | null {
  if (!durationDays) return null;
  return addDays(sowDate, durationDays).slice(0, 7);
}

/** Variant ids and shares of a combo, for Start season (`v`, `s` params). */
export function comboParams(c: Combo): { v: string; s: string; c: string } {
  return { v: c.items.map((i) => i.variantId).join(','), s: c.items.map((i) => i.share).join(','), c: c.id };
}

/** A23: roles for the layout: the first crop is the main one; on a border pattern the rest edge it. */
export function layoutRole(pattern: LayoutPattern, i: number): 'main' | 'border' | 'intercrop' {
  if (i === 0) return 'main';
  return pattern === 'border' ? 'border' : 'intercrop';
}
