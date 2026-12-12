import { z } from 'zod';
import { docMeta, e164, i18nText, id, instant, latLng, localDate, rupees } from '../primitives';
import { role } from '../roles';
import { threat } from '../content';
import { stateId } from '../geo';

/** Shared and operational collections, Phase 1 only (TRD §1A, §7.2). */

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
    }),
  ),
  priceNudge: z
    .object({ cropId: z.string(), mandi: z.string(), priceRsPerQtl: rupees, changePct: z.number() })
    .optional(),
  bundleVersion: z.string(),
  builtAt: instant,
  ...docMeta,
});
export type HomeDoc = z.infer<typeof homeDoc>;

export const PROVIDERS = ['google', 'whatsapp'] as const;

/** users/{uid}: one per login. Written only by the Worker. */
export const user = z.object({
  role,
  zones: z.array(id).optional(),
  farmerId: id.optional(),
  displayName: z.string().max(80),
  providers: z.array(z.enum(PROVIDERS)),
  lastLoginAt: instant.optional(),
  /** FCM tokens, newest last (TRD §11: max 3). */
  fcmTokens: z.array(z.string()).max(3).optional(),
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
});
export type RankedCrop = z.infer<typeof rankedCrop>;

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
  ...docMeta,
});
export type Recommendation = z.infer<typeof recommendation>;

/** weatherCells/{h3Cell}. Worker only. */
export const weatherCell = z.object({
  fetchedAt: instant,
  expiresAt: instant,
  days: z.array(daySummary).max(10),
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
] as const;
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
