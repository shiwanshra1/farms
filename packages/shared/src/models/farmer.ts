import { z } from 'zod';
import { docMeta, e164, i18nText, id, instant, latLng, localDate, rupees } from '../primitives';
import { languageCode } from '../languages';
import { localUnit, stateId } from '../geo';
import { role } from '../roles';
import { season, soilType, threat, waterSource } from '../content';

/** Farmer-owned documents under farmers/{farmerId} (TRD §7.1). */

export const CHANNELS = ['app', 'whatsapp', 'voice'] as const;
export const channel = z.enum(CHANNELS);
export type Channel = z.infer<typeof channel>;

/** farmers/{farmerId} */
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
  villageId: id.optional(),
  villageName: z.string().trim().min(1).max(120),
  zoneId: id.optional(),
  hasSmartphone: z.boolean(),
  /** F04: under-18 cannot proceed. */
  isAdultConfirmed: z.literal(true),
  createdBy: z.object({ uid: id, role }),
  nomineeName: z.string().trim().max(80).optional(),
  nomineePhone: e164.optional(),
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
  ...docMeta,
});
export type CropPlan = z.infer<typeof cropPlan>;

/** farmers/{farmerId}/logs/{logId}. Phase 1 writes only `task_done`. */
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
    note: z.string().max(500).optional(),
    ...docMeta,
  }),
  z.object({
    kind: z.literal('problem'),
    planId: id.optional(),
    plotId: id,
    date: localDate,
    note: z.string().max(500),
    ...docMeta,
  }),
  z.object({
    kind: z.literal('harvest'),
    planId: id,
    plotId: id,
    date: localDate,
    yieldQtl: z.number().nonnegative(),
    priceRsPerQtl: rupees.nonnegative().optional(),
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
