import { z } from 'zod';
import { docMeta, e164, i18nText, id, instant, latLng, localDate, rupees } from '../primitives';
import { stateId } from '../geo';
import { season, soilType, waterSource } from '../content';
import { upiId } from './farmer';

/**
 * Phase 2 collections (docs/PHASE_2_SPEC.md §16.1). Shapes only: each collection gets its Firestore
 * rules and rules tests in the step that first writes it (§16.2); until then the default-deny rules
 * keep it closed.
 */

const h3Cell = z.string().min(1).max(20);
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const rating = z.object({ avg: z.number().min(0).max(5), count: z.number().int().nonnegative() });
const shortText = (n: number) => z.string().trim().max(n);

// ------------------------------------------------------------------ Seva: partners, rate cards, bookings (§10)

/** Work a partner can be booked for in the app (the rest stays on the request form). */
export const BOOKING_SERVICES = ['labour', 'equipment', 'drone', 'expert_visit'] as const;
export const bookingService = z.enum(BOOKING_SERVICES);
export type BookingService = z.infer<typeof bookingService>;

export const PARTNER_STATUSES = ['pending', 'active', 'suspended'] as const;

/** partners/{partnerId}: verified by staff (console C17); `available` is the partner's own switch. */
export const partner = z.object({
  /** Login of the partner once they sign in (role `partner`). */
  uid: id.optional(),
  name: shortText(80).min(1),
  phone: e164,
  skills: z.array(bookingService).min(1),
  /** Machine types from content, e.g. `tractor`, `rotavator`, `drone`. */
  machines: z.array(z.string().min(1).max(40)).max(20).default([]),
  /** H3 res-7 cells the partner serves (map search + radius, computed by the Worker). */
  serviceCells: z.array(h3Cell).max(400),
  radiusKm: z.number().positive().max(100),
  zoneId: id.optional(),
  workingHours: z.object({ from: hhmm, to: hhmm }).optional(),
  upiId: upiId.optional(),
  status: z.enum(PARTNER_STATUSES),
  available: z.boolean(),
  rating: rating.optional(),
  jobsDone: z.number().int().nonnegative().default(0),
  /** Platform fees the partner still owes (ledger total, kept here for the partner's own screen). */
  feesDueRs: rupees.nonnegative().default(0),
  ...docMeta,
});
export type Partner = z.infer<typeof partner>;

export const RATE_UNITS = ['hour', 'acre', 'day', 'visit', 'worker_day'] as const;

/** Platform fee on a booking or sale: a share of the price or a fixed amount (§10.4). */
export const fee = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('pct'), value: z.number().min(0).max(50) }),
  z.object({ kind: z.literal('fixed'), value: rupees.nonnegative() }),
]);
export type Fee = z.infer<typeof fee>;

/** rateCards/{zoneId_service_unit}: partner price range per unit, plus the platform fee (console C18). */
export const rateCard = z.object({
  zoneId: id,
  service: bookingService,
  /** Machine or work type, e.g. `tractor`; empty = any. */
  workType: z.string().max(40).optional(),
  unit: z.enum(RATE_UNITS),
  priceRs: z.object({ min: rupees.nonnegative(), max: rupees.nonnegative() }),
  fee,
  ...docMeta,
});
export type RateCard = z.infer<typeof rateCard>;

export const BOOKING_SLOTS = ['now', 'morning', 'afternoon', 'full_day', 'time'] as const;
export const BOOKING_STATUSES = [
  'requested',
  'assigned',
  'on_the_way',
  'started',
  'done',
  'paid',
  'rated',
  'cancelled',
  /** No partner accepted after the last round: the team arranges it (console dispatch). */
  'dispatch',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Forward-only status order a partner may move a booking along (§16.2). */
export const BOOKING_FLOW: readonly BookingStatus[] = ['assigned', 'on_the_way', 'started', 'done', 'paid', 'rated'];

export const MAX_BROADCAST_ROUND = 3;

/** bookings/{id} (§10.1). */
export const booking = z.object({
  farmerId: id,
  zoneId: id.optional(),
  service: bookingService,
  plotId: id.optional(),
  /** Plot centroid or map pin, 5 decimals. */
  location: latLng,
  h3Cell,
  districtId: id.optional(),
  workType: z.string().min(1).max(40),
  date: localDate,
  slot: z.enum(BOOKING_SLOTS),
  time: hhmm.optional(),
  quantity: z
    .object({
      hours: z.number().positive().max(240).optional(),
      acres: z.number().positive().max(10_000).optional(),
      workers: z.number().int().positive().max(200).optional(),
    })
    .optional(),
  machineType: z.string().max(40).optional(),
  cropId: z.string().max(40).optional(),
  problem: shortText(300).optional(),
  estimate: z.object({ minRs: rupees.nonnegative(), maxRs: rupees.nonnegative(), feeRs: rupees.nonnegative() }).optional(),
  callPhone: e164,
  status: z.enum(BOOKING_STATUSES),
  /** 0 = nearest ring; widens each round until MAX_BROADCAST_ROUND, then `dispatch`. */
  broadcastRound: z.number().int().min(0).max(MAX_BROADCAST_ROUND),
  roundEndsAt: instant.optional(),
  /** Partners who were rung (rules let only them accept). */
  offeredTo: z.array(id).max(100),
  partnerId: id.optional(),
  /** Shown to the farmer once assigned. */
  partnerName: shortText(80).optional(),
  partnerPhone: e164.optional(),
  priceRs: rupees.nonnegative().optional(),
  feeRs: rupees.nonnegative().optional(),
  cancelReason: shortText(200).optional(),
  farmerRating: z.number().int().min(1).max(5).optional(),
  ratingChips: z.array(z.string().max(30)).max(6).optional(),
  /** Partner's rating of the farmer: hidden from the farmer, used for dispatch. */
  partnerRatingOfFarmer: z.number().int().min(1).max(5).optional(),
  /** A30: the partner's UPI ID, copied at accept/assign so the farmer can pay by UPI (§12.1). */
  partnerUpi: upiId.optional(),
  /** A30: the farmer's "I paid" (the partner then taps Payment received → `paid`). */
  payerMark: z.object({ at: instant, upiRef: z.string().max(40).optional() }).optional(),
  ...docMeta,
});
export type Booking = z.infer<typeof booking>;

// ------------------------------------------------------------------ Setup projects (§10.3)

export const SETUP_KINDS = [
  'drip',
  'integrated_farm',
  'hydroponics',
  'farmhouse',
  'gobar_gas',
  'compost_pit',
  'fish_pond',
  'poultry',
] as const;
export const SETUP_STAGES = ['survey', 'design', 'quote', 'finance', 'build', 'care', 'closed'] as const;

export const quoteLine = z.object({
  item: shortText(80).min(1),
  qty: z.number().positive(),
  unitRs: rupees.nonnegative(),
  subsidyRs: rupees.nonnegative().optional(),
});

export const payment = z.object({
  amountRs: rupees.positive(),
  at: instant,
  method: z.enum(['upi', 'cash', 'bank']),
  upiRef: z.string().max(40).optional(),
  /** Who confirmed it: the payee, the payer ("I paid") or staff. */
  confirmedBy: z.enum(['payee', 'payer', 'staff']),
});
export type Payment = z.infer<typeof payment>;

/** setupProjects/{id}: driven stage by stage by the team (console C19). */
export const setupProject = z.object({
  farmerId: id,
  zoneId: id.optional(),
  kind: z.enum(SETUP_KINDS),
  plotId: id.optional(),
  stage: z.enum(SETUP_STAGES),
  preferredDates: z.array(localDate).max(3).optional(),
  notes: shortText(500).optional(),
  quote: z
    .object({
      lines: z.array(quoteLine).min(1).max(50),
      totalRs: rupees.nonnegative(),
      subsidyRs: rupees.nonnegative(),
      validTill: localDate,
      status: z.enum(['sent', 'accepted', 'declined']),
    })
    .optional(),
  payments: z.array(payment).max(50).default([]),
  /** A30: the farmer's latest "I paid"; staff record it as a payment once it arrives. */
  payerMark: z.object({ amountRs: rupees.positive(), at: instant, upiRef: z.string().max(40).optional() }).optional(),
  nextStep: i18nText.optional(),
  ...docMeta,
});
export type SetupProject = z.infer<typeof setupProject>;

// ------------------------------------------------------------------ Markets (§9)

export const LISTING_UNITS = ['kg', 'qtl', 'tonne', 'dozen', 'piece', 'bundle'] as const;
export const LISTING_CATEGORIES = ['produce', 'byproduct'] as const;

/** listings/{id}: what a farmer offers. Buyers see a non-personal copy served by the Worker. */
export const listing = z.object({
  sellerFarmerId: id,
  category: z.enum(LISTING_CATEGORIES),
  cropId: z.string().max(40).optional(),
  /** Item key from content (crop, byproduct like `straw`, `husk`, `compost`). */
  itemKey: z.string().min(1).max(40),
  quantity: z.number().positive().max(1_000_000),
  unit: z.enum(LISTING_UNITS),
  priceRsPerUnit: rupees.positive(),
  availableFrom: localDate,
  availableTo: localDate,
  delivery: z.enum(['pickup', 'delivery', 'both']),
  radiusKm: z.number().positive().max(100),
  organic: z.boolean().default(false),
  grade: z.string().max(20).optional(),
  villageId: z.string().max(20).optional(),
  villageName: shortText(120).min(1),
  districtId: id,
  stateId,
  h3Cell,
  status: z.enum(['active', 'paused', 'sold', 'expired']),
  ...docMeta,
});
export type Listing = z.infer<typeof listing>;

export const ORDER_STATUSES = ['placed', 'accepted', 'ready', 'handed_over', 'paid', 'rated', 'cancelled', 'team'] as const;
/** Cascade rounds: same village, then H3 rings k = 1, 2, 4 (~10, ~20, ~40 km), then the team (§9.1). */
export const ORDER_RINGS = [0, 1, 2, 4] as const;

/** orders/{id} */
export const order = z.object({
  buyerUid: id,
  buyerVillageId: z.string().max(20).optional(),
  buyerCell: h3Cell,
  items: z
    .array(z.object({ listingId: id.optional(), itemKey: z.string().min(1).max(40), qty: z.number().positive(), unit: z.enum(LISTING_UNITS) }))
    .min(1)
    .max(20),
  status: z.enum(ORDER_STATUSES),
  /** Index into ORDER_RINGS. */
  round: z.number().int().min(0).max(ORDER_RINGS.length),
  roundEndsAt: instant.optional(),
  offeredTo: z.array(id).max(200),
  sellerFarmerId: id.optional(),
  acceptedAt: instant.optional(),
  totalRs: rupees.nonnegative().optional(),
  /** Village landmark text, set after accept. */
  pickupNote: shortText(200).optional(),
  buyerRating: z.number().int().min(1).max(5).optional(),
  ...docMeta,
});
export type Order = z.infer<typeof order>;

/**
 * orders/{id}/private/contact: names and phones, readable by the two parties only after accept
 * (kept apart so the order itself carries no phone numbers).
 */
export const orderContact = z.object({
  buyerName: shortText(80).min(1),
  buyerPhone: e164,
  sellerName: shortText(80).min(1),
  sellerPhone: e164,
  ...docMeta,
});
export type OrderContact = z.infer<typeof orderContact>;

export const BUYER_KINDS = ['trader', 'fpo', 'processor', 'cold_store', 'exporter', 'other'] as const;

/** buyers/{id}: business directory kept by staff (non-personal business data). */
export const buyerBusiness = z.object({
  name: shortText(120).min(1),
  kind: z.enum(BUYER_KINDS),
  cropIds: z.array(z.string().max(40)).max(40),
  districtId: id,
  stateId,
  location: latLng.optional(),
  phone: e164,
  whatsapp: z.boolean().default(false),
  verified: z.boolean(),
  note: shortText(300).optional(),
  ...docMeta,
});
export type BuyerBusiness = z.infer<typeof buyerBusiness>;

// ------------------------------------------------------------------ Land (§11)

export const LAND_LISTING_KINDS = ['sell', 'lease_out'] as const;
export const LAND_LISTING_STATUSES = ['pending_verification', 'verified', 'rejected', 'withdrawn', 'closed'] as const;

/**
 * landListings/{id}. Owner name, record number and boundary are private (owner + staff); the
 * Worker serves only public fields, with the pin at the village centroid (§11.3).
 */
export const landListing = z.object({
  ownerFarmerId: id,
  kind: z.enum(LAND_LISTING_KINDS),
  boundary: z.array(latLng).min(3).max(500),
  centroid: latLng,
  h3Cell,
  areaAcres: z.number().positive().max(10_000),
  villageId: z.string().max(20).optional(),
  villageName: shortText(120).min(1),
  districtId: id,
  stateId,
  priceRs: rupees.positive(),
  priceUnit: z.enum(['total', 'per_acre', 'per_acre_year']),
  leaseYears: z.number().int().positive().max(99).optional(),
  waterSources: z.array(waterSource).max(5).default([]),
  roadAccess: z.boolean().optional(),
  soilType: soilType.optional(),
  landRecordNo: shortText(60).optional(),
  ownerNameOnRecord: shortText(80).min(1),
  ownerDeclaration: z.enum(['owner', 'authorised']),
  status: z.enum(LAND_LISTING_STATUSES),
  verifiedBy: id.optional(),
  verifyNote: shortText(500).optional(),
  ...docMeta,
});
export type LandListing = z.infer<typeof landListing>;

/** landInterests/{id}: someone wants to buy or lease a listed piece of land. */
export const landInterest = z.object({
  listingId: id,
  ownerFarmerId: id,
  interestedUid: id,
  kind: z.enum(['buy', 'lease_in']),
  message: shortText(300).optional(),
  status: z.enum(['sent', 'accepted', 'declined', 'closed']),
  ...docMeta,
});
export type LandInterest = z.infer<typeof landInterest>;

/** landInterests/{id}/private/contact: written by the Worker when the owner accepts; the two parties only. */
export const landContact = z.object({
  ownerName: shortText(80).min(1),
  ownerPhone: e164,
  interestedName: shortText(80).min(1),
  interestedPhone: e164,
  /** The exact boundary, shared with the interested person only now (§11.2). */
  boundary: z.array(latLng).min(3).max(500),
  ...docMeta,
});
export type LandContact = z.infer<typeof landContact>;

// ------------------------------------------------------------------ Insurance policy (§13)

export const POLICY_SCHEMES = ['pmfby', 'rwbcis', 'private', 'other'] as const;

/** farmers/{farmerId}/policies/{id} ("Add my policy"). */
export const policy = z.object({
  scheme: z.enum(POLICY_SCHEMES),
  policyNo: shortText(40).min(1),
  insurer: shortText(80).min(1),
  cropId: z.string().min(1).max(40),
  season,
  year: z.number().int().min(2000).max(2100),
  sumInsuredRs: rupees.nonnegative().optional(),
  premiumRs: rupees.nonnegative().optional(),
  expiry: localDate.optional(),
  ...docMeta,
});
export type Policy = z.infer<typeof policy>;

// ------------------------------------------------------------------ DPDP data requests (TRD §5, A35)

export const DATA_REQUEST_TYPES = ['access', 'correction', 'erasure', 'nomination', 'grievance'] as const;
export const DATA_REQUEST_STATUSES = ['open', 'done', 'closed'] as const;

/**
 * dataRequests/{id}: a rights request tracked to its due date (90 days, aim 7). No personal data
 * beyond the farmer id: the nominee's name and phone stay on the farmer doc.
 */
export const dataRequest = z.object({
  farmerId: id,
  type: z.enum(DATA_REQUEST_TYPES),
  dueAt: localDate,
  status: z.enum(DATA_REQUEST_STATUSES),
  outcome: z.string().trim().max(500).optional(),
  ...docMeta,
});
export type DataRequest = z.infer<typeof dataRequest>;

// ------------------------------------------------------------------ Money (§12)

/** Features a subscription unlocks. Safety features (alerts, weather, care tasks) never appear here. */
export const ENTITLEMENTS = ['unlimited_plans', 'combo_planner', 'export_advice', 'priority_dispatch', 'price_alerts'] as const;
export const entitlement = z.enum(ENTITLEMENTS);
export type Entitlement = z.infer<typeof entitlement>;

/** subscriptions/{uid}: written only by the Worker from Razorpay webhooks. No card data, ever. */
export const subscription = z.object({
  plan: z.string().min(1).max(40),
  status: z.enum(['pending', 'active', 'halted', 'cancelled', 'expired']),
  currentPeriodEnd: instant.optional(),
  razorpaySubscriptionId: z.string().min(1).max(40),
  lastEventAt: instant,
  ...docMeta,
});
export type Subscription = z.infer<typeof subscription>;

/** ledger/{id}: platform fees owed by partners and sellers (staff only, §12.3). */
export const ledgerEntry = z.object({
  partyKind: z.enum(['partner', 'seller']),
  partyId: id,
  source: z.enum(['booking', 'order', 'setup']),
  sourceId: id,
  grossRs: rupees.nonnegative(),
  feeRs: rupees.nonnegative(),
  status: z.enum(['due', 'paid', 'waived']),
  /** Monday of the settlement week. */
  weekOf: localDate,
  upiRef: z.string().max(40).optional(),
  settledAt: instant.optional(),
  ...docMeta,
});
export type LedgerEntry = z.infer<typeof ledgerEntry>;

// ------------------------------------------------------------------ Operations (§13, §14)

/** tickets/{id}: support inbox (C04). */
export const ticket = z.object({
  uid: id.optional(),
  farmerId: id.optional(),
  kind: z.enum(['contact', 'dispute', 'whatsapp', 'callback']),
  subject: shortText(120).min(1),
  body: shortText(2000),
  refId: id.optional(),
  status: z.enum(['open', 'pending', 'closed']),
  assigneeUid: id.optional(),
  ...docMeta,
});
export type Ticket = z.infer<typeof ticket>;

/** zones/{id}: a set of H3 cells inside one or more districts, worked by staff (C08). */
export const zone = z.object({
  name: shortText(80).min(1),
  districtIds: z.array(id).min(1).max(20),
  cells: z.array(h3Cell).max(5000),
  managerUids: z.array(id).max(20).default([]),
  ...docMeta,
});
export type Zone = z.infer<typeof zone>;

/** agentTasks/{id}: work the console gives a field agent (A07). */
export const agentTask = z.object({
  agentUid: id,
  farmerId: id.optional(),
  kind: z.enum(['call', 'survey', 'visit', 'onboard', 'other']),
  note: shortText(500),
  dueOn: localDate,
  status: z.enum(['open', 'done']),
  ...docMeta,
});
export type AgentTask = z.infer<typeof agentTask>;

/**
 * buyerProfiles/{uid} (A39, §9.1): a buyer login's light profile. Personal data (name, phone,
 * village), kept in Firestore only, in export and erasure. The cell is the H3 res-7 cell of the
 * village or the phone's location, never the exact point. Consent is recorded on the profile.
 */
export const buyerProfile = z.object({
  name: shortText(80).min(1),
  phone: e164,
  villageName: shortText(80).min(1),
  villageId: id.optional(),
  districtId: id,
  stateId,
  cell: h3Cell,
  consent: z.object({ noticeVersion: z.string().min(1), at: instant, language: z.string().min(2).max(5) }),
  ...docMeta,
});
export type BuyerProfile = z.infer<typeof buyerProfile>;
