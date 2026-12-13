import { z } from 'zod';
import { localDate, rupees } from './primitives';

/**
 * UX 1.1 §10 and §10A: crop projection and health score. S3 holds the contract; the pure functions
 * `projection()` and `cropHealth()` come in D5 and D6.
 */

export const COST_ITEMS = ['seed', 'fertiliser', 'plant_protection', 'labour', 'irrigation', 'machinery', 'other'] as const;
export const costItem = z.enum(COST_ITEMS);
export type CostItem = z.infer<typeof costItem>;

export const COST_SOURCES = ['farmer', 'state_avg', 'content_default'] as const;
export const CONFIDENCE = ['low', 'medium', 'high'] as const;
export const confidence = z.enum(CONFIDENCE);

/** A money or quantity range; always shown as a range, never one number. */
export const range = z.object({ low: z.number(), mid: z.number(), high: z.number() });
export type Range = z.infer<typeof range>;
export const rupeeRange = z.object({ low: rupees, mid: rupees, high: rupees });
export type RupeeRange = z.infer<typeof rupeeRange>;

export const cropProjection = z.object({
  planId: z.string(),
  cropId: z.string(),
  variantId: z.string(),
  areaAcres: z.number().positive(),
  growth: z.object({
    stages: z.array(z.object({ key: z.string(), from: localDate, to: localDate })),
    harvestFrom: localDate,
    harvestTo: localDate,
    stageKey: z.string(),
    progressPct: z.number().min(0).max(100),
  }),
  investment: z.object({
    totalRs: rupees,
    items: z.array(z.object({ item: costItem, rs: rupees, source: z.enum(COST_SOURCES) })),
  }),
  yieldQtl: range,
  /** ₹/qtl in the harvest month. */
  priceAtHarvest: rupeeRange,
  mspRsPerQtl: rupees.optional(),
  incomeRs: rupeeRange,
  profitRs: rupeeRange,
  breakEvenRsPerQtl: rupees,
  /** profit_mid / cost, in %. */
  roiPct: z.number(),
  /** Storable crops only. */
  bestSell: z
    .object({ month: z.string().regex(/^\d{4}-\d{2}$/), extraRsPerQtl: rupees, extraPct: z.number() })
    .optional(),
  confidence,
  /** True while any input is a PLACEHOLDER content value: the UI shows an "estimate" chip. */
  placeholder: z.boolean(),
  forecastMethod: z.string().optional(),
});
export type CropProjection = z.infer<typeof cropProjection>;

export const HEALTH_BANDS = ['good', 'watch', 'act'] as const;
export const HEALTH_REASONS = [
  'on_schedule',
  'tasks_late',
  'risk_soon',
  'risk_severe',
  'past_duration',
  'needs_water',
  'price_below_cost',
] as const;
export const cropHealth = z.object({
  score: z.number().int().min(0).max(100),
  band: z.enum(HEALTH_BANDS),
  reasons: z.array(z.enum(HEALTH_REASONS)).max(3),
});
export type CropHealth = z.infer<typeof cropHealth>;

/** Score → band (UX 1.1 §10A: ≥ 75 good, 50–74 watch, < 50 act). */
export function healthBand(score: number): CropHealth['band'] {
  return score >= 75 ? 'good' : score >= 50 ? 'watch' : 'act';
}

export const earningsEstimate = z.object({ lowRs: rupees, highRs: rupees, confidence });
export type EarningsEstimate = z.infer<typeof earningsEstimate>;
