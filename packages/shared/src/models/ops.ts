import { z } from 'zod';
import { e164, id, instant, latLng, localDate, paise } from '../primitives';
import { role } from '../roles';
import { dataRequestType } from '../consent';
import { threat } from '../content';
import { stateId } from '../geo';

/** users/{uid}: one per login (farmer or staff). */
export const user = z.object({
  role,
  farmerId: z.string().nullable(),
  displayName: z.string().optional(),
  zones: z.array(z.string()).default([]),
  states: z.array(stateId).default([]),
  providers: z.array(z.enum(['google', 'whatsapp', 'agent_created'])),
  phone: e164.optional(),
  email: z.email().optional(),
  active: z.boolean().default(true),
  createdAt: instant,
  lastLoginAt: instant.optional(),
});
export type User = z.infer<typeof user>;

/** phoneIndex/{e164} and emailIndex/{email}: account linking. Worker-only. */
export const identityIndex = z.object({
  uid: z.string().nullable(),
  /** Set for a farmer an agent created before they ever signed in. */
  farmerId: z.string().nullable(),
  verifiedAt: instant.nullable(),
});
export type IdentityIndex = z.infer<typeof identityIndex>;

export const rankedCrop = z.object({
  cropId: z.string(),
  variantId: z.string(),
  score: z.number().min(0).max(100),
  fit: z.number().min(0).max(100),
  riskPct: z.number().min(0).max(100),
  investmentPerAcrePaise: paise,
  expectedReturnPerAcrePaise: paise,
  careLevel: z.enum(['low', 'medium', 'high']),
  reasons: z.array(z.string()),
});
export type RankedCrop = z.infer<typeof rankedCrop>;

/** recommendations/{id}: stored exactly as shown, to compare advice with outcome. */
export const recommendation = z.object({
  farmerId: id,
  plotId: id,
  zoneId: z.string().optional(),
  season: z.enum(['kharif', 'rabi', 'zaid']),
  year: z.number().int(),
  ranked: z.array(rankedCrop),
  suggestedMix: z.array(z.object({ cropId: z.string(), areaAcres: z.number() })),
  status: z.enum(['draft', 'approved', 'sent', 'rejected']),
  approverUid: z.string().optional(),
  rejectNote: z.string().optional(),
  contentVersion: z.string(),
  createdAt: instant,
  decidedAt: instant.optional(),
});
export type Recommendation = z.infer<typeof recommendation>;

export const forecastDay = z.object({
  date: localDate,
  tMaxC: z.number(),
  tMinC: z.number(),
  rainMm: z.number(),
  windKmh: z.number(),
  gustKmh: z.number().optional(),
  symbol: z.string().optional(),
});
export type ForecastDay = z.infer<typeof forecastDay>;

/** weatherCells/{h3Cell} */
export const weatherCell = z.object({
  h3Cell: z.string(),
  center: latLng,
  fetchedAt: instant,
  expiresAt: instant,
  days: z.array(forecastDay),
  flags: z.array(z.object({ date: localDate, threat, severity: z.enum(['warning', 'danger']) })),
});
export type WeatherCell = z.infer<typeof weatherCell>;

/** riskEvents/{id} */
export const riskEvent = z.object({
  threat,
  from: localDate,
  to: localDate,
  cells: z.array(z.string()),
  zoneIds: z.array(z.string()),
  affectedFarmerIds: z.array(z.string()),
  draftAlert: z.object({ title: z.string(), body: z.string() }),
  status: z.enum(['draft', 'approved', 'sent', 'false_alarm']),
  approverUid: z.string().optional(),
  createdAt: instant,
});
export type RiskEvent = z.infer<typeof riskEvent>;

export const SERVICES = ['labour', 'tractor', 'rotavator', 'sprayer', 'harvester', 'drone', 'expert_visit', 'farm_setup'] as const;
export const service = z.enum(SERVICES);
export type Service = z.infer<typeof service>;

export const BOOKING_STATUSES = ['requested', 'assigned', 'on_the_way', 'done', 'paid', 'rated', 'cancelled'] as const;
export const bookingStatus = z.enum(BOOKING_STATUSES);
export type BookingStatus = z.infer<typeof bookingStatus>;

/** bookings/{id} */
export const booking = z.object({
  farmerId: id,
  plotId: id,
  zoneId: z.string().optional(),
  service,
  date: localDate,
  slot: z.enum(['morning', 'afternoon']),
  hours: z.number().positive().optional(),
  acres: z.number().positive().optional(),
  workers: z.number().int().positive().optional(),
  pricePaise: paise,
  partnerId: z.string().nullable(),
  status: bookingStatus,
  payment: z.object({ method: z.enum(['upi', 'cash']).nullable(), paidAt: instant.nullable(), markedBy: z.string().nullable() }),
  rating: z.number().int().min(1).max(5).nullable(),
  raisedBy: z.object({ uid: z.string(), role }),
  createdAt: instant,
  updatedAt: instant,
});
export type Booking = z.infer<typeof booking>;

/** partners/{id}: workers, machine owners, drone operators. */
export const partner = z.object({
  name: z.string(),
  phone: e164,
  skills: z.array(service),
  machines: z.array(z.string()),
  zoneIds: z.array(z.string()),
  verified: z.boolean(),
  suspended: z.boolean().default(false),
  rating: z.number().min(0).max(5).nullable(),
  jobsDone: z.number().int().default(0),
  createdAt: instant,
});
export type Partner = z.infer<typeof partner>;

export const SETUP_TYPES = ['integrated_farm', 'drip', 'hydroponic_tower', 'gobar_gas', 'compost_pit', 'farmhouse'] as const;
export const SETUP_STAGES = ['survey', 'design', 'quote', 'finance', 'build', 'care'] as const;

export const quoteLine = z.object({
  itemId: z.string(),
  label: z.string(),
  qty: z.number(),
  unitPricePaise: paise,
  kind: z.enum(['item', 'labour', 'subsidy']),
});
export type QuoteLine = z.infer<typeof quoteLine>;

/** setupProjects/{id} (+ items, payments subcollections) */
export const setupProject = z.object({
  farmerId: id,
  zoneId: z.string().optional(),
  type: z.enum(SETUP_TYPES),
  stage: z.enum(SETUP_STAGES),
  surveyDate: localDate.nullable(),
  quote: z.object({ lines: z.array(quoteLine), sentAt: instant.nullable(), acceptedAt: instant.nullable() }).nullable(),
  valuePaise: paise,
  paidPaise: paise,
  ownerUid: z.string().nullable(),
  createdAt: instant,
  updatedAt: instant,
});
export type SetupProject = z.infer<typeof setupProject>;

export const REQUEST_TYPES = ['scheme_help', 'insurance_enrol', 'insurance_claim', 'sell_produce', 'expert_callback', 'protection_help'] as const;

/** requests/{id}: one concierge inbox. */
export const conciergeRequest = z.object({
  type: z.enum(REQUEST_TYPES),
  farmerId: id,
  zoneId: z.string().optional(),
  refId: z.string().optional(), // schemeId, cropId, riskEventId ...
  details: z.record(z.string(), z.unknown()).default({}),
  status: z.enum(['open', 'in_progress', 'done', 'closed']),
  ownerUid: z.string().nullable(),
  raisedBy: z.object({ uid: z.string(), role }),
  createdAt: instant,
  updatedAt: instant,
});
export type ConciergeRequest = z.infer<typeof conciergeRequest>;

/** dataRequests/{id}: DPDP rights requests. */
export const dataRequest = z.object({
  type: dataRequestType,
  farmerId: id,
  uid: z.string().nullable(),
  details: z.string().max(2000).optional(),
  status: z.enum(['open', 'in_progress', 'done', 'rejected']),
  dueAt: instant,
  outcome: z.string().optional(),
  createdAt: instant,
  closedAt: instant.nullable(),
});
export type DataRequest = z.infer<typeof dataRequest>;

/** tickets/{id} */
export const ticket = z.object({
  farmerId: z.string().nullable(),
  channel: z.enum(['app', 'whatsapp', 'call']),
  subject: z.string(),
  status: z.enum(['open', 'pending', 'closed']),
  assigneeUid: z.string().nullable(),
  createdAt: instant,
  updatedAt: instant,
});
export type Ticket = z.infer<typeof ticket>;

/** zones/{zoneId} */
export const zone = z.object({
  name: z.string(),
  stateId,
  districtId: z.string(),
  cells: z.array(z.string()),
  managerUid: z.string().nullable(),
  agentUids: z.array(z.string()),
  rateCard: z.record(z.string(), z.object({ unit: z.enum(['hour', 'acre', 'visit', 'day']), pricePaise: paise })),
  mandis: z.array(z.string()).default([]),
  active: z.boolean(),
});
export type Zone = z.infer<typeof zone>;

/** content/{version}: metadata; the bundle itself is in KV. */
export const contentVersion = z.object({
  version: z.string(),
  notes: z.string(),
  publishedBy: z.string(),
  publishedAt: instant,
});
export type ContentVersion = z.infer<typeof contentVersion>;
