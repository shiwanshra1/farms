import { z } from 'zod';
import { docMeta, e164, i18nText, id, instant, latLng, localDate, rupees } from '../primitives';
import { persona, role } from '../roles';
import { threat, waterSource } from '../content';
import { localUnit } from '../geo';
import { stateId } from '../geo';
import { cropHealth, earningsEstimate } from '../projection';
import { suggestion } from '../suggest';
import { entitlement } from './phase2';
import { layoutPattern } from '../ml/types';
import { engineSnapshot } from '../engine/snapshot';

/** Shared and operational collections, Phase 1 only (TRD §1A, §7.2), plus 1.1 additions (UX 1.1 §12.1). */

export const NEXT_TASK_KINDS = ['spray', 'fertiliser', 'irrigation', 'weeding', 'other'] as const;
export const nextTask = z.object({ kind: z.enum(NEXT_TASK_KINDS), dueOn: localDate });
export type NextTask = z.infer<typeof nextTask>;

export const SKY_STATES = ['sunny', 'cloudy', 'rain', 'storm'] as const;
export const weatherNow = z.object({
  tempC: z.number(),
  windKph: z.number().nonnegative(),
  humidityPct: z.number().min(0).max(100),
  rainChancePct: z.number().min(0).max(100),
  sky: z.enum(SKY_STATES),
});
export type WeatherNow = z.infer<typeof weatherNow>;

/** One day of forecast, as stored in weatherCells and home. */
export const daySummary = z.object({
  date: localDate,
  tMaxC: z.number(),
  tMinC: z.number(),
  rainMm: z.number().nonnegative(),
  windKmh: z.number().nonnegative(),
  gustKmh: z.number().nonnegative().optional(),
  /** MET Norway symbol code, e.g. `heavyrainandthunder`. */
  symbol: z.string().optional(),
});
export type DaySummary = z.infer<typeof daySummary>;

/** One forecast hour, kept for the next 24 hours in weatherCells so Home can show "now" (UX 1.1 D1). */
export const hourSummary = z.object({
  /** Start of the hour, ISO 8601 UTC. */
  at: z.iso.datetime(),
  tempC: z.number(),
  windKph: z.number().nonnegative(),
  humidityPct: z.number().min(0).max(100),
  rainMm: z.number().nonnegative(),
  symbol: z.string().optional(),
});
export type HourSummary = z.infer<typeof hourSummary>;

export const riskFlag = z.object({
  date: localDate,
  threat,
  severity: z.enum(['warning', 'danger']),
});
export type RiskFlagDoc = z.infer<typeof riskFlag>;

export const alertRef = z.object({
  alertId: id,
  kind: z.enum(['risk', 'task', 'status', 'broadcast']),
  threat: threat.optional(),
  title: i18nText,
  body: i18nText,
});
export type AlertRef = z.infer<typeof alertRef>;

/**
 * home/{farmerId}: one pre-built document for the Today screen, so opening the
 * app costs one read (TRD §7.3). Written only by the Worker.
 */
export const homeDoc = z.object({
  farmerId: id,
  weather: z.object({
    cell: z.string(),
    days: z.array(daySummary).max(10),
    /** Any risk in the next 10 days. */
    risk: z.boolean(),
    /** 1.1: the cell's current hour, for the Home sky and weather chips. */
    now: weatherNow.optional(),
  }),
  topAlert: alertRef.optional(),
  crops: z.array(
    z.object({
      planId: id,
      plotId: id,
      cropId: z.string(),
      day: z.number().int(),
      totalDays: z.number().int().positive(),
      stageKey: z.string(),
      // 1.1 (D1, D6): precomputed so the Home card needs no other read on cold start.
      plotName: z.string().max(60).optional(),
      areaAcres: z.number().positive().optional(),
      variantId: z.string().optional(),
      sowDate: localDate.optional(),
      nextTasks: z.array(nextTask).max(3).optional(),
      health: cropHealth.optional(),
      earnings: earningsEstimate.optional(),
    }),
  ),
  priceNudge: z
    .object({ cropId: z.string(), mandi: z.string(), priceRsPerQtl: rupees, changePct: z.number() })
    .optional(),
  /** 1.1 (D6): at most 6; Home shows the top 3. */
  suggestions: z.array(suggestion).max(6).optional(),
  bundleVersion: z.string(),
  builtAt: instant,
  ...docMeta,
});
/** UX 1.1 §12.1: the home doc must stay under this many bytes (as JSON). */
export const HOME_DOC_MAX_BYTES = 40_000;
export type HomeDoc = z.infer<typeof homeDoc>;

export const PROVIDERS = ['google', 'whatsapp'] as const;

/** users/{uid}: one per login. Written only by the Worker. */
export const user = z.object({
  /** The role in use now (also the token's `role` claim). */
  role,
  /**
   * Every role this person has joined (founder, 19 Dec). Empty: a new login that has not chosen yet.
   * Missing: a login from before 0.3.1, which holds only `role`.
   */
  roles: z.array(persona).max(3).optional(),
  /** The partners/{id} of a verified farm worker, kept while they use another role. */
  partnerId: id.optional(),
  zones: z.array(id).optional(),
  farmerId: id.optional(),
  displayName: z.string().max(80),
  providers: z.array(z.enum(PROVIDERS)),
  lastLoginAt: instant.optional(),
  /** FCM tokens, newest last (TRD §11: max 3). */
  fcmTokens: z.array(z.string()).max(3).optional(),
  /** Phase 2: premium features, written only by the Worker from the subscription. */
  entitlements: z.array(entitlement).optional(),
  ...docMeta,
});
export type User = z.infer<typeof user>;

/** phoneIndex/{e164}: phone → login and agent-created farmer. Worker only. */
export const phoneIndex = z.object({ uid: id.optional(), farmerId: id.optional(), ...docMeta });
export type PhoneIndex = z.infer<typeof phoneIndex>;

/** emailIndex/{emailLower}. Worker only. */
export const emailIndex = z.object({ uid: id, ...docMeta });
export type EmailIndex = z.infer<typeof emailIndex>;

export const VERDICTS = ['recommended', 'good_backup', 'good_add_on', 'avoid'] as const;
export const LEVELS = ['low', 'medium', 'high'] as const;

export const rankedCrop = z.object({
  variantId: z.string(),
  cropId: z.string(),
  score: z.number().min(0).max(100),
  fit: z.enum(LEVELS),
  /** Rounded to 5 (PRD §8). */
  riskPct: z.number().min(0).max(100),
  investmentPerAcre: rupees,
  returnPerAcre: rupees,
  careLevel: z.enum(LEVELS),
  verdict: z.enum(VERDICTS),
  /** Keys of template sentences in the bundle. */
  reasons: z.array(z.string()),
  /** Phase 2: profit per acre after risk (₹), for "Better than your choice" differences. */
  riskAdjustedProfit: z.number().int().optional(),
});
export type RankedCrop = z.infer<typeof rankedCrop>;

/** A combo of crops (and maybe a livestock unit) on one plot (§7.4). */
export const combo = z.object({
  id: z.string().min(1).max(40),
  /** e.g. "2 + 3": main plants + vegetables. */
  label: z.string().min(1).max(40),
  items: z
    .array(
      z.object({ variantId: z.string(), share: z.number().min(0).max(1), pattern: layoutPattern }),
    )
    .min(2)
    .max(7),
  livestock: z.array(z.string().max(40)).max(2).optional(),
  totals: z.object({
    investmentRs: rupees.nonnegative(),
    profitRs: z.object({ low: rupees, high: rupees }),
    riskPct: z.number().min(0).max(100),
  }),
  reasons: z.array(z.string()).max(6),
});
export type Combo = z.infer<typeof combo>;

export const RECOMMENDATION_STATUSES = [
  'requested',
  'draft',
  'approved',
  'rejected',
  'sent',
] as const;

/** recommendations/{id}: stored exactly as shown, to compare advice with outcome later. */
export const recommendation = z.object({
  farmerId: id,
  plotId: id,
  zoneId: id.optional(),
  targetSowDate: localDate,
  ranked: z.array(rankedCrop).default([]),
  /** Area share per variant, 0..1, summing to 1. */
  mix: z.array(z.object({ variantId: z.string(), share: z.number().min(0).max(1) })).default([]),
  status: z.enum(RECOMMENDATION_STATUSES),
  approvedBy: id.optional(),
  note: z.string().max(1000).optional(),
  engineVersion: z.string().optional(),
  // Phase 2 (§7, §16.1)
  /** The crop the farmer said they plan to grow, if any. */
  named: z.string().max(40).optional(),
  /** Up to 3 crops with higher risk-adjusted profit than `named`. */
  alternatives: z.array(rankedCrop).max(3).optional(),
  /** Short-cycle crops that fit before, after or under the main crop. */
  quick: z
    .array(rankedCrop.extend({ fitsFrom: localDate.optional(), fitsTo: localDate.optional() }))
    .max(6)
    .optional(),
  combos: z.array(combo).max(6).optional(),
  /** Model id → version used for this plan. */
  modelVersions: z.record(z.string(), z.string()).optional(),
  /** Non-personal cell features copied for on-device re-scoring (§6.8 stage 7). */
  cellFeatures: z.record(z.string(), z.unknown()).optional(),
  /** M7: what the plan was made from, so the phone re-scores it offline with the same engine. */
  engineInputs: engineSnapshot.optional(),
  /** M8: predicted yield (qtl/acre) and price (₹/qtl) ranges by variant id, for realised-vs-predicted. */
  predicted: z
    .record(
      z.string(),
      z.object({
        yield: z.object({ p10: z.number(), p50: z.number(), p90: z.number() }),
        price: z.object({ p10: z.number(), p50: z.number(), p90: z.number() }),
      }),
    )
    .optional(),
  ...docMeta,
});
export type Recommendation = z.infer<typeof recommendation>;

/** weatherCells/{h3Cell}. Worker only. */
export const weatherCell = z.object({
  fetchedAt: instant,
  expiresAt: instant,
  days: z.array(daySummary).max(10),
  hours: z.array(hourSummary).max(24).optional(),
  flags: z.array(riskFlag),
  ...docMeta,
});
export type WeatherCell = z.infer<typeof weatherCell>;

/** riskEvents/{id}. Drafted by the Worker, approved by staff. */
export const riskEvent = z.object({
  threat,
  cells: z.array(z.string()).min(1),
  zoneIds: z.array(id).optional(),
  from: localDate,
  to: localDate,
  severity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  affectedFarmerIds: z.array(id),
  draft: z.object({ title: i18nText, steps: z.array(i18nText) }),
  status: z.enum(['draft', 'approved', 'sent', 'false_alarm']),
  approvedBy: id.optional(),
  ...docMeta,
});
export type RiskEvent = z.infer<typeof riskEvent>;

export const SERVICE_REQUEST_TYPES = [
  'labour',
  'equipment',
  'drone',
  'integrated_farm',
  'hydroponics',
  'drip',
  'farmhouse',
  'expert_visit',
  'scheme_help',
  'insurance_help',
  'contact',
  'privacy_access',
  'privacy_erasure',
  'privacy_grievance',
  'other',
  // 1.1 (U9): land requests, handled offline by the team like the others.
  'land_sell',
  'land_buy',
  'land_lease_in',
  'land_lease_out',
  // Phase 2 (§8.5, §9.4)
  'organic_help',
  'export_help',
] as const;
export const LAND_REQUEST_TYPES = [
  'land_sell',
  'land_buy',
  'land_lease_in',
  'land_lease_out',
] as const;
export const LAND_PURPOSES = ['farming', 'farmhouse', 'other'] as const;
export const YES_NO_UNSURE = ['yes', 'no', 'not_sure'] as const;

/** UX 1.1 §5.7. Every field optional; `villageIds` are LGD village codes (≤ 3). */
export const landRequest = z.object({
  areaAcres: z.number().positive().max(10_000).optional(),
  areaLocal: z.number().positive().max(100_000).optional(),
  localUnit: localUnit.optional(),
  /** For buy / lease in: the range wanted. */
  areaMinAcres: z.number().positive().max(10_000).optional(),
  areaMaxAcres: z.number().positive().max(10_000).optional(),
  priceRs: rupees.nonnegative().max(10_000_000_000).optional(),
  priceUnit: z.enum(['total', 'per_acre', 'per_acre_year']).optional(),
  villageIds: z.array(z.string().min(1).max(20)).max(3).optional(),
  purpose: z.enum(LAND_PURPOSES).optional(),
  byDate: localDate.optional(),
  waterSource: waterSource.optional(),
  roadAccess: z.boolean().optional(),
  docsReady: z.enum(YES_NO_UNSURE).optional(),
});
export type LandRequest = z.infer<typeof landRequest>;
export const serviceRequestType = z.enum(SERVICE_REQUEST_TYPES);
export type ServiceRequestType = z.infer<typeof serviceRequestType>;

export const SERVICE_REQUEST_STATUSES = ['sent', 'in_progress', 'done', 'closed'] as const;
/** Resend free plan: 100 emails a day, so 5 requests per farmer per day (PRD §6.4A). */
export const SERVICE_REQUESTS_PER_DAY = 5;
export const SERVICE_REQUEST_DETAILS_MAX = 500;

/** serviceRequests/{id} (F25, F37, F38). */
export const serviceRequest = z.object({
  farmerId: id,
  zoneId: id.optional(),
  type: serviceRequestType,
  /** Stored to 5 decimals; see `roundCoord`. */
  location: latLng.extend({ accuracyM: z.number().nonnegative() }),
  plotId: id.optional(),
  districtId: id.optional(),
  stateId: stateId.optional(),
  date: localDate.optional(),
  flexible: z.boolean(),
  quantity: z
    .object({
      hours: z.number().positive().optional(),
      workers: z.number().int().positive().optional(),
      acres: z.number().positive().optional(),
    })
    .optional(),
  details: z.string().max(SERVICE_REQUEST_DETAILS_MAX).optional(),
  callPhone: e164,
  /** Scheme ID for scheme_help / insurance_help. */
  refId: z.string().max(128).optional(),
  /** Land request details (land_* types only). */
  land: landRequest.optional(),
  status: z.enum(SERVICE_REQUEST_STATUSES),
  emailStatus: z.enum(['pending', 'sent', 'failed']),
  emailAttempts: z.number().int().nonnegative(),
  ...docMeta,
});
export type ServiceRequest = z.infer<typeof serviceRequest>;

/** What a farmer may create: a fresh request, not yet emailed (TRD §8). */
export const newServiceRequest = serviceRequest.extend({
  status: z.literal('sent'),
  emailStatus: z.literal('pending'),
  emailAttempts: z.literal(0),
});
export type NewServiceRequest = z.infer<typeof newServiceRequest>;

/** content/{version}: metadata only; the bundle itself lives in KV. */
export const contentVersion = z.object({
  publishedAt: instant,
  publishedBy: id,
  notes: z.string().max(2000),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  ...docMeta,
});
export type ContentVersion = z.infer<typeof contentVersion>;
