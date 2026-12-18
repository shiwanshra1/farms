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
});
export type ContentBundle = z.infer<typeof contentBundle>;
