import { z } from 'zod';
import { docMeta, e164, i18nText, id, instant, latLng, localDate, rupees } from '../primitives';
import { languageCode } from '../languages';
import { localUnit, stateId } from '../geo';
import { role } from '../roles';
import { season, soilType, threat, waterSource } from '../content';
import { costItem } from '../projection';
import { planLayout } from '../ml/types';

/** 1.1: UPI ID, e.g. ramesh.k@okaxis (UX 1.1 §12.1). */
export const UPI_ID_RE = /^[\w.-]{2,256}@[a-zA-Z]{2,64}$/;
export const upiId = z.string().trim().regex(UPI_ID_RE, 'Write a UPI ID like name@bank');

/** Farmer-owned documents under farmers/{farmerId} (TRD §7.1). */

export const CHANNELS = ['app', 'whatsapp', 'voice'] as const;
export const channel = z.enum(CHANNELS);
export type Channel = z.infer<typeof channel>;

/** farmers/{farmerId} */
export const NOMINEE_RELATIONS = ['spouse', 'son', 'daughter', 'father', 'mother', 'brother', 'sister', 'other'] as const;

export const farmer = z.object({
  farmerId: id,
  /** Empty for a farmer an agent created who has not signed in yet. */
  authUid: id.optional(),
  name: z.string().trim().min(1).max(80),
  phone: e164.optional(),
  email: z.email().optional(),
  language: languageCode,
  channels: z.array(channel).min(1),
  stateId,
  districtId: id,
  /** 1.1: LGD village code when chosen with the place search. */
  villageId: id.optional(),
  villageName: z.string().trim().min(1).max(120),
  /** 1.1: LGD sub-district (tehsil / taluk) code. */
  subDistrictLgd: z.string().regex(/^\d{1,8}$/).optional(),
  // 1.1 optional farm records (D7: core purpose; no bank account numbers).
  /** Kisan ID / AgriStack farmer ID. */
  kisanId: z.string().trim().regex(/^[A-Za-z0-9-]{4,32}$/).optional(),
  kccHolder: z.boolean().optional(),
  pmKisan: z.boolean().optional(),
  upiId: upiId.optional(),
  zoneId: id.optional(),
  hasSmartphone: z.boolean(),
  /** F04: under-18 cannot proceed. */
  isAdultConfirmed: z.literal(true),
  createdBy: z.object({ uid: id, role }),
  nomineeName: z.string().trim().max(80).optional(),
  nomineePhone: e164.optional(),
  /** A35 (DPDP nomination): who the nominee is to the farmer. */
  nomineeRelation: z.enum(NOMINEE_RELATIONS).optional(),
  lastActiveAt: instant.optional(),
  /** Set when erasure is requested; the retention job removes the data. */
  deletedAt: instant.optional(),
  ...docMeta,
});
export type Farmer = z.infer<typeof farmer>;

export const SOIL_SOURCES = ['guess', 'farmer', 'test'] as const;

/** farmers/{farmerId}/plots/{plotId}. Derived fields come from `plotGeometry()`. */
export const plot = z.object({
  name: z.string().trim().min(1).max(60),
  /** Open ring: the first point is not repeated at the end. */
  boundary: z.array(latLng).min(3).max(500),
  centroid: latLng,
  /** H3 resolution 7. */
  h3Cell: z.string().min(1),
  /** Precision 7. */
  geohash: z.string().length(7),
  areaAcres: z.number().positive(),
  localUnit,
  areaLocal: z.number().positive(),
  stateId,
  districtId: id,
  agroRegionId: z.string(),
  zoneId: id.optional(),
  soilType,
  soilSource: z.enum(SOIL_SOURCES),
  /** F07: at least one. */
  waterSources: z.array(waterSource).min(1),
  floodProne: z.boolean().optional(),
  /** 1.1: khasra / khatauni number, as the farmer writes it. */
  landRecordNo: z.string().trim().min(1).max(60).optional(),
  /** A26 "My move to organic": the day the farmer started (the 3-year plan counts from it). */
  organicStartedOn: localDate.optional(),
  ...docMeta,
});
export type Plot = z.infer<typeof plot>;

export const HISTORY_PROBLEMS = ['flood', 'drought', 'pests', 'hail', 'disease'] as const;

/** farmers/{farmerId}/history/{plotId_season_year} (F08, optional). */
export const historyEntry = z.object({
  plotId: id,
  season,
  year: z.number().int().min(2000).max(2100),
  cropId: z.string().min(1),
  yieldPerAcre: z.number().nonnegative().optional(),
  unit: z.enum(['bags', 'quintal']),
  problems: z.array(z.enum(HISTORY_PROBLEMS)),
  ...docMeta,
});
export type HistoryEntry = z.infer<typeof historyEntry>;

export const historyId = (plotId: string, s: z.infer<typeof season>, year: number) =>
  `${plotId}_${s}_${year}`;

/** farmers/{farmerId}/cropPlans/{planId} */
export const cropPlan = z.object({
  plotId: id,
  cropId: z.string().min(1),
  variantId: z.string().min(1),
  /** Content bundle version the plan started with, so content changes never break a running crop. */
  contentVersion: z.string().min(1),
  sowDate: localDate,
  areaAcres: z.number().positive(),
  status: z.enum(['active', 'harvested', 'abandoned']),
  recommendationId: id.optional(),
  endDate: localDate.optional(),
  /** 1.1 (U9): the farmer's own costs for this season, per item, whole crop (not per acre). */
  costs: z.partialRecord(costItem, rupees.nonnegative().max(100_000_000)).optional(),
  // Phase 2 (§16.1)
  variety: z.string().trim().min(1).max(60).optional(),
  /** Set when the plan is one crop of a chosen combo; plans of one combo share it. */
  comboId: id.optional(),
  layout: planLayout.optional(),
  ...docMeta,
});
export type CropPlan = z.infer<typeof cropPlan>;

/** Phase 2 log chips (§8.1). */
export const ACTION_CHIPS = ['sowing', 'irrigation', 'fertiliser', 'spray', 'weeding', 'other'] as const;
export const PROBLEM_CHIPS = ['pest', 'disease', 'water_logging', 'dry_spell', 'hail', 'animal_damage', 'other'] as const;
export const SOLD_WHERE = ['mandi', 'trader', 'marketplace', 'other'] as const;
export const FEEDBACK_CHIPS = ['weather', 'pests', 'price', 'water', 'labour', 'seed', 'advice', 'other'] as const;
/** A36 field agent visit (A04). */
export const VISIT_PURPOSES = ['onboarding', 'advice', 'survey', 'follow_up', 'request', 'other'] as const;

/** farmers/{farmerId}/logs/{logId}. Phase 1 wrote only `task_done`; Phase 2 adds the rest (§8). */
export const farmLog = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('task_done'),
    planId: id,
    plotId: id,
    /** The care template task id. */
    taskKey: z.string().min(1),
    date: localDate,
    note: z.string().max(500).optional(),
    ...docMeta,
  }),
  z.object({
    kind: z.literal('action'),
    planId: id.optional(),
    plotId: id,
    date: localDate,
    chip: z.enum(ACTION_CHIPS).optional(),
    qty: z.number().positive().max(1_000_000).optional(),
    qtyUnit: z.string().max(20).optional(),
    /** Feeds "My actual costs". */
    costRs: rupees.nonnegative().max(10_000_000).optional(),
    note: z.string().max(500).optional(),
    ...docMeta,
  }),
  z.object({
    kind: z.literal('problem'),
    planId: id.optional(),
    plotId: id,
    date: localDate,
    chip: z.enum(PROBLEM_CHIPS).optional(),
    severity: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    affectedPct: z.number().min(0).max(100).optional(),
    note: z.string().max(500).optional(),
    ...docMeta,
  }),
  z.object({
    kind: z.literal('harvest'),
    planId: id,
    plotId: id,
    date: localDate,
    qty: z.number().nonnegative().max(1_000_000),
    qtyUnit: z.enum(['qtl', 'kg']),
    soldNow: z.boolean(),
    priceRsPerQtl: rupees.nonnegative().optional(),
    soldWhere: z.enum(SOLD_WHERE).optional(),
    grade: z.string().max(20).optional(),
    /** Last picking: the plan ends (`status: 'harvested'`). */
    lastPicking: z.boolean(),
    note: z.string().max(500).optional(),
    ...docMeta,
  }),
  z.object({
    kind: z.literal('feedback'),
    planId: id,
    plotId: id,
    date: localDate,
    overall: z.number().int().min(1).max(5),
    adviceRight: z.enum(['yes', 'partly', 'no']),
    growAgain: z.boolean(),
    wentWrong: z.array(z.enum(FEEDBACK_CHIPS)).max(8),
    note: z.string().max(500).optional(),
    ...docMeta,
  }),
  /** A36: a field agent's visit to the farmer (1 doc). The plot is optional (a new farmer has none). */
  z.object({
    kind: z.literal('visit'),
    plotId: id.optional(),
    date: localDate,
    agentUid: id,
    purpose: z.enum(VISIT_PURPOSES),
    outcome: z.string().trim().max(300).optional(),
    nextVisitOn: localDate.optional(),
    note: z.string().max(500).optional(),
    ...docMeta,
  }),
]);
export type FarmLog = z.infer<typeof farmLog>;

/** farmers/{farmerId}/alerts/{alertId}: the farmer's inbox. */
export const farmerAlert = z.object({
  kind: z.enum(['risk', 'task', 'status', 'broadcast']),
  title: i18nText,
  body: i18nText,
  audioKey: z.string().optional(),
  riskEventId: id.optional(),
  threat: threat.optional(),
  sentVia: z.array(channel),
  sentAt: instant,
  readAt: instant.optional(),
  actedAt: instant.optional(),
  action: z.enum(['done', 'book', 'call']).optional(),
  ...docMeta,
});
export type FarmerAlert = z.infer<typeof farmerAlert>;
