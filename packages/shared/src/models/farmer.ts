import { z } from 'zod';
import { e164, id, instant, latLng, localDate } from '../primitives';
import { languageCode, dialectCode } from '../languages';
import { landUnit, stateId } from '../geo';
import { consentSummary } from '../consent';
import { season, soilType, waterSource } from '../content';

export const alertChannel = z.enum(['app', 'whatsapp', 'voice']);
export type AlertChannel = z.infer<typeof alertChannel>;

/** farmers/{farmerId} */
export const farmer = z.object({
  name: z.string().min(1).max(80),
  phone: e164.optional(),
  email: z.email().optional(),
  language: languageCode,
  dialect: dialectCode.optional(),
  channels: z.array(alertChannel).min(1),
  village: z.string().max(120),
  stateId,
  districtId: z.string(),
  blockId: z.string().optional(),
  zoneId: z.string().optional(),
  hasSmartphone: z.boolean(),
  /** Empty for a farmer an agent created who has not signed in yet. */
  authUid: z.string().nullable(),
  createdBy: z.object({ uid: z.string(), role: z.enum(['farmer', 'agent', 'admin', 'zone_manager']) }),
  ageConfirmed18: z.boolean(),
  consent: consentSummary.nullable(),
  landUnit: landUnit.optional(),
  /** Nominee under DPDP, who may act for the farmer. */
  nominee: z.object({ name: z.string(), phone: e164, relation: z.string() }).optional(),
  createdAt: instant,
  updatedAt: instant,
  lastActiveAt: instant.optional(),
  /** Set when erasure is requested; the deletion job removes the data. */
  deletedAt: instant.nullable(),
});
export type Farmer = z.infer<typeof farmer>;

/** farmers/{farmerId}/plots/{plotId} */
export const plot = z.object({
  name: z.string().max(60),
  boundary: z.array(latLng).min(3),
  centroid: latLng,
  h3Cell: z.string(),
  geohash: z.string(),
  stateId,
  districtId: z.string(),
  zoneId: z.string().optional(),
  areaAcres: z.number().positive(),
  areaLocal: z.object({ value: z.number(), unit: landUnit }),
  soilType,
  soilSource: z.enum(['location_guess', 'farmer_confirmed', 'agent', 'soil_test']),
  waterSources: z.array(waterSource),
  floodProne: z.boolean().default(false),
  capturedBy: z.enum(['tap_corners', 'walk_boundary', 'agent_walk']),
  createdAt: instant,
  updatedAt: instant,
});
export type Plot = z.infer<typeof plot>;

/** farmers/{farmerId}/history/{season-year} */
export const seasonHistory = z.object({
  plotId: id,
  season,
  year: z.number().int(),
  cropId: z.string(),
  yieldBagsPerAcre: z.number().optional(),
  problems: z.array(z.enum(['flood', 'pests', 'hail', 'drought', 'disease', 'price', 'other'])),
});
export type SeasonHistory = z.infer<typeof seasonHistory>;

/** farmers/{farmerId}/cropPlans/{planId} */
export const cropPlan = z.object({
  plotId: id,
  cropId: z.string(),
  variantId: z.string(),
  /** Content bundle version this plan was started with; changes never break a running crop. */
  contentVersion: z.string(),
  careTemplateVersion: z.number().int(),
  sowingDate: localDate,
  areaAcres: z.number().positive(),
  status: z.enum(['planned', 'running', 'harvested', 'abandoned']),
  recommendationId: z.string().optional(),
  createdAt: instant,
  updatedAt: instant,
});
export type CropPlan = z.infer<typeof cropPlan>;

/** farmers/{farmerId}/logs/{logId} */
export const farmLog = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('action'),
    cropPlanId: id,
    taskId: z.string().optional(),
    note: z.string().max(500).optional(),
    on: localDate,
    at: instant,
  }),
  z.object({
    type: z.literal('problem'),
    cropPlanId: id,
    problem: z.string().max(500),
    on: localDate,
    at: instant,
  }),
  z.object({
    type: z.literal('harvest'),
    cropPlanId: id,
    yieldQtl: z.number().nonnegative(),
    pricePerQtlPaise: z.number().int().optional(),
    whatWentWrong: z.string().max(500).optional(),
    on: localDate,
    at: instant,
  }),
]);
export type FarmLog = z.infer<typeof farmLog>;

/** farmers/{farmerId}/alerts/{alertId}: the farmer's inbox. */
export const farmerAlert = z.object({
  kind: z.enum(['care_task', 'weather_risk', 'price', 'booking', 'scheme', 'system']),
  title: z.string(),
  body: z.string(),
  channel: alertChannel,
  riskEventId: z.string().optional(),
  sentAt: instant,
  readAt: instant.nullable(),
  actedAt: instant.nullable(),
  action: z.enum(['done', 'book_help', 'remind_tomorrow', 'call_me']).nullable(),
});
export type FarmerAlert = z.infer<typeof farmerAlert>;

/**
 * home/{farmerId}: one pre-built document for the Today screen, so opening
 * the app costs about one read. Written by the cron Worker daily and on change.
 */
export const homeDoc = z.object({
  farmerId: id,
  builtAt: instant,
  language: languageCode,
  weather: z.object({
    h3Cell: z.string(),
    days: z
      .array(
        z.object({
          date: localDate,
          condition: z.enum(['clear', 'cloudy', 'rain', 'storm', 'heat']),
          tMaxC: z.number(),
          tMinC: z.number(),
          rainMm: z.number(),
        }),
      )
      .max(10),
    riskInWindow: z.boolean(),
  }),
  topAlert: z
    .object({ alertId: z.string(), title: z.string(), body: z.string(), severity: z.enum(['info', 'warning', 'danger']) })
    .nullable(),
  crops: z.array(
    z.object({
      cropPlanId: id,
      cropId: z.string(),
      plotName: z.string(),
      day: z.number().int(),
      durationDays: z.number().int(),
      stageKey: z.string(),
    }),
  ),
  priceNudges: z.array(z.object({ cropId: z.string(), mandi: z.string(), changePct: z.number() })).max(3),
});
export type HomeDoc = z.infer<typeof homeDoc>;
