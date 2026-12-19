import { z } from 'zod';
import { pilotRegion } from '../pilot';
import { i18nText, rupees } from '../primitives';
import { languageCode } from '../languages';
import { stateId } from '../geo';

/**
 * Content that is the same for everyone. It is edited in the console,
 * published as a versioned JSON bundle to Workers KV, and cached on the phone,
 * so it costs zero Firestore reads.
 */

/** Text in every supported language; `hi` and `en` are required. Same as `i18nText`. */
export const localized = i18nText;
export type Localized = z.infer<typeof localized>;

export const season = z.enum(['kharif', 'rabi', 'zaid']);
export type Season = z.infer<typeof season>;

export const soilType = z.enum([
  'alluvial',
  'black',
  'red',
  'laterite',
  'sandy',
  'clay',
  'loamy',
  'saline',
  'peaty',
  'unknown',
]);
export type SoilType = z.infer<typeof soilType>;

export const waterSource = z.enum(['canal', 'tubewell', 'borewell', 'pond', 'rainfed']);
export type WaterSource = z.infer<typeof waterSource>;

export const tolerance = z.enum(['low', 'medium', 'high']);

/** Month-day window, e.g. { from: '06-15', to: '07-15' }. May wrap the year end. */
export const monthDayWindow = z.object({
  from: z.string().regex(/^\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{2}-\d{2}$/),
});
export type MonthDayWindow = z.infer<typeof monthDayWindow>;

export const cropStage = z.object({
  key: z.string(), // e.g. 'germination', 'vegetative', 'flowering'
  name: localized,
  fromDay: z.number().int().min(0),
  toDay: z.number().int().min(0),
  /** Which plant illustration / Rive state to show. */
  art: z.string(),
});
export type CropStage = z.infer<typeof cropStage>;

export const careTaskKind = z.enum([
  'weed',
  'spray',
  'irrigate',
  'feed',
  'sow',
  'transplant',
  'harvest',
  'inspect',
  'protect',
]);
export type CareTaskKind = z.infer<typeof careTaskKind>;

export const careTaskTemplate = z.object({
  id: z.string(),
  dayOffset: z.number().int(), // days after sowing
  kind: careTaskKind,
  title: localized,
  howTo: localized,
  organicOption: localized.optional(),
  quantity: localized.optional(),
  /** Shift by a day if rain is forecast (e.g. spraying). */
  avoidRain: z.boolean().default(false),
  audioKey: z.string().optional(),
  artKey: z.string().optional(),
});
export type CareTaskTemplate = z.infer<typeof careTaskTemplate>;

export const crop = z.object({
  id: z.string(), // 'wheat', 'paddy', 'makka' ...
  name: localized,
  family: z.string().optional(),
  art: z.string(),
  waterNeed: tolerance,
  floodTolerance: tolerance,
  heatTolerance: tolerance,
  frostTolerance: tolerance,
  soils: z.array(soilType),
  /** Phase 2 §7.3: a quick crop (every variant ≤ 90 days) that can fit before, after or under a main crop. */
  shortCycle: z.boolean().optional(),
  /** §7.5: row × plant spacing in metres, for plant counts on the layout (PLACEHOLDER content). */
  spacingM: z.object({ row: z.number().positive(), plant: z.number().positive() }).optional(),
});
export type Crop = z.infer<typeof crop>;

/** Regional variant: Punjab wheat and Bihar wheat are sown weeks apart. */
export const cropRegionVariant = z.object({
  id: z.string(),
  cropId: z.string(),
  agroRegionId: z.string(),
  season,
  sowingWindow: monthDayWindow,
  varieties: z.array(z.string()),
  durationDays: z.number().int().positive(),
  costPerAcreRs: rupees,
  typicalYieldQtlPerAcre: z.number(),
  stages: z.array(cropStage),
  careTemplateId: z.string(),
});
export type CropRegionVariant = z.infer<typeof cropRegionVariant>;

export const careTemplate = z.object({
  id: z.string(),
  version: z.number().int(),
  tasks: z.array(careTaskTemplate),
});
export type CareTemplate = z.infer<typeof careTemplate>;

export const threat = z.enum([
  'heavy_rain',
  'flood',
  'hail',
  'cyclone',
  'frost',
  'heatwave',
  'dry_spell',
  'high_wind',
  'pest',
]);
export type Threat = z.infer<typeof threat>;

/** Local risk calendar per district: when each threat tends to strike. */
export const riskCalendarEntry = z.object({
  districtId: z.string(),
  threat,
  window: monthDayWindow,
  /** Rough chance per year, 0..1 (e.g. Ballia August flood ~0.5). */
  annualProbability: z.number().min(0).max(1),
  source: z.enum(['public_data', 'field_agent', 'farmer_history']),
});
export type RiskCalendarEntry = z.infer<typeof riskCalendarEntry>;

export const playbook = z.object({
  id: z.string(),
  threat,
  stageKeys: z.array(z.string()).optional(),
  steps: z.array(localized),
});
export type Playbook = z.infer<typeof playbook>;

export const scheme = z.object({
  id: z.string(), // 'pm-kisan', 'pmfby', 'kcc', 'pmksy', 'pmmsy' ...
  name: localized,
  summary: localized,
  /** Empty = central scheme for everyone. */
  states: z.array(stateId).default([]),
  kind: z.enum(['income', 'insurance', 'credit', 'irrigation', 'fisheries', 'subsidy', 'other']),
  officialUrl: z.url().optional(),
  audioKey: z.string().optional(),
});
export type Scheme = z.infer<typeof scheme>;

export const agroRegion = z.object({ id: z.string(), name: localized, states: z.array(stateId) });

export const district = z.object({
  id: z.string(), // LGD code
  stateId,
  name: localized,
  agroRegionId: z.string(),
  defaultLanguage: languageCode.optional(),
});
export type District = z.infer<typeof district>;

// ------------------------------------------------------------------ 1.1 content (C10, UX 1.1 §7.3, §10, §11)

/** Agmarknet commodity → our id (C10 `commodities.json`). */
export const commodity = z.object({
  /** Exact Agmarknet name, e.g. "Bengal Gram(Gram)(Whole)". */
  agmarknet: z.string().min(1),
  id: z.string().min(1),
  name: localized,
  unit: z.enum(['qtl', 'kg', 'nos', 'dozen']).default('qtl'),
  storable: z.boolean().default(false),
  perishableDays: z.number().int().positive().optional(),
  /** Months a farmer can usually store it after harvest (0 = sell at harvest). */
  maxStorageMonths: z.number().int().min(0).max(12).default(0),
  /** Include in the price-history load and forecasts. */
  forecast: z.boolean().default(false),
  illustration: z.string().optional(),
  /** Our crop id when it is one of the bundle's crops. */
  cropId: z.string().optional(),
});
export type Commodity = z.infer<typeof commodity>;

/** MSP, ₹/qtl, entered by the founder each season (D8). */
export const mspEntry = z.object({
  cropId: z.string(),
  year: z.string().regex(/^\d{4}-\d{2}$/),
  season,
  rsPerQtl: rupees,
});
export type MspEntry = z.infer<typeof mspEntry>;

/** Default cost of cultivation per acre, by crop and state (D8; PLACEHOLDER until entered). */
export const costRow = z.object({
  cropId: z.string(),
  /** Empty = all states. */
  stateId: stateId.optional(),
  perAcreRs: z.partialRecord(
    z.enum([
      'seed',
      'fertiliser',
      'plant_protection',
      'labour',
      'irrigation',
      'machinery',
      'other',
    ]),
    rupees.nonnegative(),
  ),
});
export type CostRow = z.infer<typeof costRow>;

/** 1.1 thresholds (PLACEHOLDER values in content, UX 1.1 §10, §10A, §11). */
export const thresholds11 = z.object({
  yieldBand: z.object({ low: z.number(), high: z.number() }),
  districtYieldClamp: z.object({ min: z.number(), max: z.number() }),
  storageRsPerQtlMonth: rupees.nonnegative(),
  priceRisingPct: z.number(),
  priceRisingChance: z.number().min(0).max(1),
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
});
export type Thresholds11 = z.infer<typeof thresholds11>;

// ------------------------------------------------------------------ Phase 2 combo content (C12c, §7.3–§7.4, §8.4)
// Every record is PLACEHOLDER until the founder verifies it (`_verifiedBy`).

/** How two crops do side by side in one plot. */
export const COMPATIBILITY = ['companion', 'neutral', 'avoid'] as const;
export const compatibilityPair = z
  .object({
    a: z.string(),
    b: z.string(),
    relation: z.enum(COMPATIBILITY),
    reason: localized,
  })
  .refine((p) => p.a !== p.b, 'a pair needs two different crops');
export type CompatibilityPair = z.infer<typeof compatibilityPair>;

export const COMBO_KINDS = [
  'intercrop',
  'border',
  'trap',
  'tree_understorey',
  'polyculture',
] as const;
export const COMBO_ROLES = ['main', 'intercrop', 'border', 'trap', 'understorey'] as const;
/** A named pattern: main crop plus others, with a row ratio and a layout (§7.4, §7.5). */
export const comboPattern = z
  .object({
    id: z.string(),
    name: localized,
    kind: z.enum(COMBO_KINDS),
    crops: z
      .array(
        z.object({
          cropId: z.string(),
          role: z.enum(COMBO_ROLES),
          rows: z.number().int().positive().optional(),
        }),
      )
      .min(2)
      .max(7),
    layout: z.enum(['rows', 'grid', 'border', 'alley', 'beds']),
    seasons: z.array(season).min(1),
    minAcres: z.number().positive().optional(),
    note: localized.optional(),
  })
  .refine((c) => c.crops.filter((x) => x.role === 'main').length === 1, 'exactly one main crop')
  .refine(
    (c) => new Set(c.crops.map((x) => x.cropId)).size === c.crops.length,
    'a crop appears once',
  );
export type ComboPattern = z.infer<typeof comboPattern>;

export const LIVESTOCK_KINDS = ['dairy', 'poultry', 'fish_pond', 'goat', 'bee_boxes'] as const;
/** One mixed-farming unit (§7.4): space, water, money, and the residue → feed → manure links. */
export const livestockUnit = z.object({
  id: z.string(),
  kind: z.enum(LIVESTOCK_KINDS),
  name: localized,
  /** What one unit is, e.g. "2 cows", "100 birds". */
  unit: localized,
  spaceSqm: z.number().positive(),
  waterLitresPerDay: z.number().nonnegative(),
  setupCostRs: rupees,
  runningCostRsPerYear: rupees,
  incomeRsPerYear: rupees,
  /** Crops whose residue can feed this unit. */
  feedFromResidue: z.array(z.string()),
  manureKgPerYear: z.number().nonnegative(),
  minPlotAcres: z.number().positive(),
  labourHoursPerDay: z.number().nonnegative(),
});
export type LivestockUnit = z.infer<typeof livestockUnit>;

/** A crop or a whole family (`cereal`, `pulse`, …) in a rotation rule. */
const cropOrFamily = z
  .object({ cropId: z.string().optional(), family: z.string().optional() })
  .refine(
    (x) => (x.cropId === undefined) !== (x.family === undefined),
    'give a cropId or a family',
  );
/** M-NEXT rules (§8.4): what to grow, or not, after a crop, with the soil reason. */
export const rotationRule = z.object({
  id: z.string(),
  after: cropOrFamily,
  next: z.array(cropOrFamily).min(1),
  kind: z.enum(['prefer', 'avoid']),
  /** Score nudge for the next crop, −1..1 (rotationBonus in §6.4). */
  bonus: z.number().min(-1).max(1),
  reason: localized,
});
export type RotationRule = z.infer<typeof rotationRule>;

/** Organic toolkit (§8.5), content `organic.json`. Every record is a PLACEHOLDER until verified. */
export const organicRecipe = z.object({
  id: z.string(),
  title: localized,
  /** What it is for, one line. */
  use: localized,
  artKey: z.string().optional(),
  /** Days until it is ready to use (shown, optional). */
  readyInDays: z.number().int().min(0).max(365).optional(),
  ingredients: z.array(localized).max(20).default([]),
  steps: z.array(localized).min(1).max(20),
});
export type OrganicRecipe = z.infer<typeof organicRecipe>;

export const ORGANIC_PHASES = ['conversion', 'green_manure', 'rotation', 'bio_inputs', 'buffer'] as const;
/** One task of "My move to organic": `dayOffset` days after the farmer starts (3 years ≈ 1095). */
export const organicPlanTask = z.object({
  id: z.string(),
  dayOffset: z.number().int().min(0).max(1200),
  phase: z.enum(ORGANIC_PHASES),
  title: localized,
  howTo: localized,
  recipeId: z.string().optional(),
});
export type OrganicPlanTask = z.infer<typeof organicPlanTask>;

/** "Soil health" actions; shown when the plot matches (no condition = every plot). */
export const soilAction = z.object({
  id: z.string(),
  when: z
    .object({
      soils: z.array(soilType).optional(),
      /** Last crop on the plot was of this family. */
      afterFamily: z.string().optional(),
      waterSources: z.array(waterSource).optional(),
    })
    .default({}),
  text: localized,
  recipeId: z.string().optional(),
});
export type SoilAction = z.infer<typeof soilAction>;

export const organicContent = z.object({
  recipes: z.array(organicRecipe),
  plan: z.array(organicPlanTask),
  soilActions: z.array(soilAction),
});
export type OrganicContent = z.infer<typeof organicContent>;

/**
 * A29 setup catalogue (§10.3): what each team-built setup is, a typical cost range, the subsidy hint.
 * `kind` is one of SETUP_KINDS (checked by the bundle builder; content cannot import models).
 */
export const setupItem = z.object({
  kind: z.string(),
  title: localized,
  what: localized,
  /** Typical cost for the unit shown, e.g. per acre or per unit. */
  costRs: z.object({ min: rupees.nonnegative(), max: rupees.nonnegative() }),
  unit: localized,
  subsidyHint: localized.optional(),
  artKey: z.string().optional(),
});
export type SetupItem = z.infer<typeof setupItem>;

/**
 * A32 export section (§9.4), founder-maintained PLACEHOLDER content: no live trade data. A product
 * links to a crop for the "Your land suits this" badge (M-SUIT ≥ `suitThreshold`).
 */
export const exportProduct = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/),
  cropId: z.string().max(40).optional(),
  name: localized,
  hsCode: z.string().regex(/^[0-9]{4,10}$/),
  importers: z.array(z.string().max(60)).max(12),
  /** India's export value by year, US$ million (founder-entered). */
  valueTrend: z.array(z.object({ year: z.number().int().min(2000).max(2100), usdMn: z.number().nonnegative() })).max(10),
  benchmarks: z.array(z.object({ kind: z.enum(['residue', 'grade', 'certification', 'packaging', 'other']), text: localized })).max(20),
  deals: z.array(localized).max(6).optional(),
  states: z.array(z.string().max(10)).max(36),
});
export type ExportProduct = z.infer<typeof exportProduct>;
export const exportsContent = z.object({
  /** M-SUIT (0–1) at or above this shows "Your land suits this". */
  suitThreshold: z.number().min(0).max(1),
  products: z.array(exportProduct).max(60),
});
export type ExportsContent = z.infer<typeof exportsContent>;

export const contentBundle = z.object({
  version: z.string(),
  publishedAt: z.iso.datetime(),
  crops: z.array(crop),
  variants: z.array(cropRegionVariant),
  careTemplates: z.array(careTemplate),
  playbooks: z.array(playbook),
  riskCalendar: z.array(riskCalendarEntry),
  schemes: z.array(scheme),
  agroRegions: z.array(agroRegion),
  districts: z.array(district),
  // 1.1 (C10); optional so a 1.0 bundle still validates.
  commodities: z.array(commodity).optional(),
  msp: z.array(mspEntry).optional(),
  costs: z.array(costRow).optional(),
  /** stateId → agro region for districts without their own content. */
  stateDefaultRegion: z.record(z.string(), z.string()).optional(),
  thresholds11: thresholds11.optional(),
  /** Phase 2 (D14): pilot districts and their status. */
  pilotRegions: z.array(pilotRegion).optional(),
  /**
   * M7: trained model files the phone may run (never `serverOnly`), checked with `loadModel` when
   * used. The phone takes the one whose version a plan names.
   */
  models: z.array(z.unknown()).max(20).optional(),
  /** Phase 2 combo content (C12c). */
  compatibility: z.array(compatibilityPair).optional(),
  combos: z.array(comboPattern).optional(),
  livestock: z.array(livestockUnit).optional(),
  rotations: z.array(rotationRule).optional(),
  /** A26 organic toolkit. */
  organic: organicContent.optional(),
  /** A29 setup catalogue. */
  setup: z.array(setupItem).optional(),
  /** A32 export section. */
  exports: exportsContent.optional(),
  /** A30: the company's UPI ID for setup payments and platform fees (blank = pay by asking the team). */
  payTo: z.object({ upiId: z.string().max(260), name: z.string().max(80) }).optional(),
});
export type ContentBundle = z.infer<typeof contentBundle>;
