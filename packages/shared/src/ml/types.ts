import { z } from 'zod';
import { i18nText, localDate } from '../primitives';

/**
 * Interfaces of the intelligence layer (docs/PHASE_2_SPEC.md §6). Every model has a rule-based
 * baseline and, later, a trained version behind the same `predict(input) → prediction` shape, so
 * swapping one for the other never changes callers. Model files are JSON (tables or tree lists)
 * that the Worker and the phone both run with one evaluator (§6.6).
 */

export const MODEL_IDS = [
  'suitability',
  'yield',
  'price',
  'risk',
  'profit',
  'combo',
  'next',
] as const;
export const modelId = z.enum(MODEL_IDS);
export type ModelId = z.infer<typeof modelId>;

/** P10 / P50 / P90 of a quantity. */
export const quantiles = z
  .object({ p10: z.number(), p50: z.number(), p90: z.number() })
  .refine((q) => q.p10 <= q.p50 && q.p50 <= q.p90, 'p10 ≤ p50 ≤ p90');
export type Quantiles = z.infer<typeof quantiles>;

/** What every model returns: a value, a range when it has one, reasons, and which model said it. */
export const prediction = z.object({
  value: z.number(),
  range: quantiles.optional(),
  /** 0..1: how sure the model is (baselines report what their rules allow). */
  confidence: z.number().min(0).max(1),
  /** Keys of reason sentences in the content bundle, shown in the farmer's language. */
  reasons: z.array(z.string().min(1)).max(6),
  modelVersion: z.string().min(1),
  /** True when a trained model failed and the baseline answered instead. */
  baselineUsed: z.boolean().optional(),
});
export type Prediction = z.infer<typeof prediction>;

/** Non-personal features of one H3 res-7 cell (D1 `cell_features`, §6.4). Everything optional: data may be missing. */
export const cellFeatures = z.object({
  cell: z.string().min(1).max(20),
  districtLgd: z.string().regex(/^\d{1,6}$/),
  agroRegionId: z.string().optional(),
  soil: z
    .object({
      // USDA classes as ml/pipelines/rasters.py writes them (M1).
      texture: z
        .enum([
          'sand',
          'loamy_sand',
          'sandy_loam',
          'loam',
          'silt_loam',
          'silt',
          'sandy_clay_loam',
          'clay_loam',
          'silty_clay_loam',
          'sandy_clay',
          'silty_clay',
          'clay',
          'other',
        ])
        .optional(),
      ph: z.number().min(0).max(14).optional(),
      organicCarbonPct: z.number().min(0).max(100).optional(),
      nitrogenGPerKg: z.number().min(0).optional(),
      cec: z.number().min(0).optional(),
    })
    .partial(),
  /** 12 monthly values, January first. */
  rainMmByMonth: z.array(z.number().min(0)).length(12).optional(),
  tMaxCByMonth: z.array(z.number()).length(12).optional(),
  tMinCByMonth: z.array(z.number()).length(12).optional(),
  elevationM: z.number().optional(),
  slopeDeg: z.number().min(0).max(90).optional(),
  /** Loss events per year from risk calendars (1 in N years → 1/N). */
  floodFreq: z.number().min(0).max(1).optional(),
  droughtFreq: z.number().min(0).max(1).optional(),
  nearestMandiKm: z.number().min(0).optional(),
  dataVersion: z.string().min(1),
});
export type CellFeatures = z.infer<typeof cellFeatures>;

/** Seasonal outlook (§6.3): ENSO and IOD indices plus the IMD category the founder enters in the console. */
export const seasonOutlook = z.object({
  enso: z.enum(['el_nino', 'la_nina', 'neutral']),
  ensoStrength: z.enum(['weak', 'moderate', 'strong']).optional(),
  oni: z.number().min(-5).max(5).optional(),
  iod: z.enum(['positive', 'negative', 'neutral']),
  imdMonsoon: z.enum(['deficient', 'below_normal', 'normal', 'above_normal', 'excess']).optional(),
  text: i18nText.optional(),
  asOf: localDate,
});
export type SeasonOutlook = z.infer<typeof seasonOutlook>;

// ------------------------------------------------------------------ model files

/** Histogram of one feature (M8): bins from `edges`, then a missing-value bin. */
export const inputHist = z
  .object({
    edges: z.array(z.number()).min(1).max(50),
    counts: z.array(z.number().nonnegative()),
  })
  .refine((h) => h.counts.length === h.edges.length + 2, 'counts must have edges + 2 bins')
  .refine((h) => h.edges.every((e, i) => i === 0 || e > h.edges[i - 1]!), 'edges must increase');
export type InputHist = z.infer<typeof inputHist>;

const modelMeta = {
  model: modelId,
  modelVersion: z.string().min(1),
  trainedAt: z.iso.datetime(),
  dataVersion: z.string().min(1),
  /** Feature names in the order the model reads them. */
  features: z.array(z.string().min(1)).min(1).max(200),
  metrics: z.record(z.string(), z.number()),
  /** Too big or needs server-only data: left out of the phone bundle. */
  serverOnly: z.boolean().default(false) /**
   * M8: the training inputs per feature as a histogram (`edges` ascending; `counts` has one bin
   * below the first edge, one per gap, one at or above the last edge, then one for missing), the
   * reference for drift. Optional: a model without it is not checked for drift.
   */,
  inputHist: z.record(z.string(), inputHist).optional(),
};

/**
 * A tree node: a split (feature index, threshold, children) or a leaf (value). A value `<= t` goes
 * left, `> t` right; a missing value goes left, or right when `m` is 1 (as LightGBM decided).
 */
export const treeNode = z.union([
  z.object({
    f: z.number().int().nonnegative(),
    t: z.number(),
    l: z.number().int().nonnegative(),
    r: z.number().int().nonnegative(),
    m: z.literal(1).optional(),
  }),
  z.object({ v: z.number() }),
]);
export type TreeNode = z.infer<typeof treeNode>;

export const modelFile = z.discriminatedUnion('kind', [
  /** Coefficients or lookup tables (baselines, linear/logistic, seasonal tables). */
  z.object({ kind: z.literal('table'), ...modelMeta, table: z.record(z.string(), z.unknown()) }),
  /** Gradient-boosted trees exported from LightGBM/XGBoost; one list of trees per output (e.g. p10/p50/p90). */
  z.object({
    kind: z.literal('trees'),
    ...modelMeta,
    baseScore: z.number().default(0),
    /** Applied to the summed trees: `sigmoid` for logistic (risk) models, `exp` for log-target models. */
    transform: z.enum(['identity', 'sigmoid', 'exp']).default('identity'),
    outputs: z.record(z.string(), z.array(z.array(treeNode).min(1)).min(1).max(2000)),
  }),
]);
export type ModelFile = z.infer<typeof modelFile>;

// ------------------------------------------------------------------ combos and layouts (§7.4, §7.5)

export const LAYOUT_PATTERNS = ['rows', 'grid', 'border', 'alley', 'beds'] as const;
export const layoutPattern = z.enum(LAYOUT_PATTERNS);
export type LayoutPattern = z.infer<typeof layoutPattern>;

/** Where one crop of a plan sits in the plot's layout. */
export const planLayout = z.object({
  pattern: layoutPattern,
  /** Share of the plot, 0..1. */
  share: z.number().min(0).max(1),
  plantCount: z.number().int().nonnegative().optional(),
});
export type PlanLayout = z.infer<typeof planLayout>;
