import { z } from 'zod';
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
});
export type ContentBundle = z.infer<typeof contentBundle>;
