import { z } from 'zod';
import { languageCode } from './languages';
import { persona, role, type Persona } from './roles';
import { localDate, rupees } from './primitives';
import { lgdCode, placeDistrict, placeState, placeSubDistrict, placeVillage } from './places';
import { priceForecast } from './forecast';
import { cropProjection } from './projection';
import { daySummary } from './models/ops';
import { modelId, seasonOutlook } from './ml/types';
import { e164, latLng as latLngSchema } from './primitives';
import { upiId } from './models/farmer';
import { BOOKING_SLOTS, BOOKING_STATUSES, bookingService, hhmm, LAND_LISTING_KINDS, LISTING_CATEGORIES, LISTING_UNITS, ORDER_STATUSES } from './models/phase2';
import { soilType, waterSource } from './content';

/**
 * Contracts between the app/console and the API Worker (TRD §9). Each B step
 * adds the schemas for its routes here, merged before the screens that use them.
 */

/** Every error response: `{ error: { code, message } }` with a proper HTTP status. */
export const apiError = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
export type ApiError = z.infer<typeof apiError>;

/** POST /v1/auth/wa/start and /v1/auth/wa/link/start */
export const waStartReq = z.object({ deviceId: z.string().min(8).max(128) });
export type WaStartReq = z.infer<typeof waStartReq>;

export const waStartRes = z.object({
  sid: z.string(),
  /** 4 digits; the farmer sends "LOGIN <code>". */
  code: z.string().regex(/^\d{4}$/),
  waLink: z.url(),
  expiresAt: z.iso.datetime(),
});
export type WaStartRes = z.infer<typeof waStartRes>;

/** GET /v1/auth/wa/status?sid= */
export const waStatusRes = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('expired') }),
  z.object({ status: z.literal('verified'), customToken: z.string(), isNewUser: z.boolean() }),
  /** Linking only: the phone already belongs to another account (HTTP 409). */
  z.object({ status: z.literal('conflict') }),
]);
export type WaStatusRes = z.infer<typeof waStatusRes>;

/** POST /v1/auth/bootstrap */
/**
 * A39: who a brand-new login signs up as. Used only on the first sign-in (no users/{uid} yet):
 * farmer (default), buyer (role `buyer`) or worker (role `partner`, verified later by staff).
 */
export const SIGN_UP_AS = ['farmer', 'buyer', 'worker'] as const;
export type SignUpAs = (typeof SIGN_UP_AS)[number];
export const bootstrapReq = z.object({
  language: languageCode.optional(),
  as: z.enum(SIGN_UP_AS).optional(),
  /** 0.3.1: the app asks a new login for its roles after consent, so the Worker waits (no farmerId yet). */
  askRoles: z.boolean().optional(),
});
export type BootstrapReq = z.infer<typeof bootstrapReq>;

export const bootstrapRes = z.object({
  uid: z.string(),
  role,
  /** Every role this person has joined; empty until a new login chooses (0.3.1). */
  roles: z.array(persona).default([]),
  farmerId: z.string().nullable(),
  /** The client must refresh its ID token when true. */
  claimsChanged: z.boolean(),
});
export type BootstrapRes = z.infer<typeof bootstrapRes>;

/** The app's word for a role: a farm worker is the `partner` role. */
export const personaOf = (as: SignUpAs): Persona => (as === 'worker' ? 'partner' : as);
export const signUpAsOf = (p: Persona): SignUpAs => (p === 'partner' ? 'worker' : p);

/**
 * POST /v1/auth/roles (founder, 19 Dec): join roles and choose the one in use. `add` joins more
 * roles (never removes one); `active` must be one of the person's roles after adding.
 */
export const rolesReq = z.object({ add: z.array(z.enum(SIGN_UP_AS)).max(3).default([]), active: z.enum(SIGN_UP_AS) });
export type RolesReq = z.infer<typeof rolesReq>;

/** POST /v1/admin/staff/:uid/role */
export const setRoleReq = z.object({ role, zones: z.array(z.string()).max(20).optional() });
export type SetRoleReq = z.infer<typeof setRoleReq>;

/** POST /v1/service-requests/:id/notify */
export const notifyServiceRequestRes = z.object({
  emailStatus: z.enum(['pending', 'sent', 'failed']),
});
export type NotifyServiceRequestRes = z.infer<typeof notifyServiceRequestRes>;

// ------------------------------------------------------------------ 1.1 (UX 1.1 §6.3, §8.4, §10)

/** GET /v1/places/states */
export const placesStatesRes = z.object({ version: z.string(), states: z.array(placeState) });
export type PlacesStatesRes = z.infer<typeof placesStatesRes>;

/** GET /v1/places/districts?state=<lgd> */
export const placesDistrictsRes = z.object({
  version: z.string(),
  districts: z.array(placeDistrict),
});
export type PlacesDistrictsRes = z.infer<typeof placesDistrictsRes>;

/** GET /v1/places/subdistricts?district=<lgd> */
export const placesSubDistrictsRes = z.object({
  version: z.string(),
  subDistricts: z.array(placeSubDistrict),
});
export type PlacesSubDistrictsRes = z.infer<typeof placesSubDistrictsRes>;

/** GET /v1/places/villages?district=<lgd> */
export const placesVillagesRes = z.object({
  version: z.string(),
  districtLgd: lgdCode,
  stateLgd: lgdCode,
  villages: z.array(placeVillage),
});
export type PlacesVillagesRes = z.infer<typeof placesVillagesRes>;

/** GET /v1/places/pin/:pin */
export const placesPinRes = z.object({
  pin: z.string().regex(/^\d{6}$/),
  stateLgd: lgdCode,
  districtLgd: lgdCode,
  villages: z.array(placeVillage),
});
export type PlacesPinRes = z.infer<typeof placesPinRes>;

/** GET /v1/places/nearest?lat=&lng= (village list arrives with D3; until then district only). */
export const placesNearestRes = z.object({
  stateLgd: lgdCode,
  districtLgd: lgdCode,
  subDistrictLgd: lgdCode.optional(),
  villages: z
    .array(z.object({ lgd: lgdCode, name: z.string(), distanceKm: z.number().nonnegative() }))
    .max(10),
});
export type PlacesNearestRes = z.infer<typeof placesNearestRes>;

/**
 * GET /v1/places/locate?kind=…&lgd=…&district=…[&sub=…][&state=…] (D8, PHASE_2_SPEC §5): where the
 * map flies for a picked place. `district` is the district LGD (for a district, the same code);
 * `sub` the village's sub-district (fallback); `state` the state LGD (kind state, or a fallback to
 * outlines). Public place data; 1 KV read when the district's coordinates are loaded.
 */
export const LOCATE_KINDS = ['village', 'subdistrict', 'district', 'state'] as const;
export const placesLocateQuery = z.object({
  kind: z.enum(LOCATE_KINDS),
  lgd: lgdCode,
  district: lgdCode.optional(),
  sub: lgdCode.optional(),
  state: lgdCode.optional(),
});
export type PlacesLocateQuery = z.infer<typeof placesLocateQuery>;
export const placesLocateRes = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** [minLng, minLat, maxLng, maxLat] for districts and states: fit the map to it. */
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  approx: z.boolean(),
  zoom: z.number().int().min(3).max(18),
});
export type PlacesLocateRes = z.infer<typeof placesLocateRes>;

/** GET /v1/mandi/markets?district=<lgd> */
export const mandiMarketsRes = z.object({
  districtLgd: lgdCode,
  markets: z.array(z.object({ market: z.string(), lastSeen: localDate })),
});
export type MandiMarketsRes = z.infer<typeof mandiMarketsRes>;

export const mandiPrice = z.object({
  market: z.string(),
  commodity: z.string(),
  /** Our commodity id when known (content `commodities.json`). */
  commodityId: z.string().optional(),
  variety: z.string().optional(),
  date: localDate,
  min: rupees,
  max: rupees,
  modal: rupees,
  /** Change in modal price over 14 days, %. */
  change14dPct: z.number().optional(),
});
export type MandiPrice = z.infer<typeof mandiPrice>;

/** GET /v1/mandi?district=<lgd>&market= (1.1 shape) */
export const mandiLatestRes = z.object({
  districtLgd: lgdCode,
  market: z.string().optional(),
  prices: z.array(mandiPrice),
});
export type MandiLatestRes = z.infer<typeof mandiLatestRes>;

/** GET /v1/mandi/forecast?district=&commodity=&market=&granularity=month|day */
export const mandiForecastRes = z.object({
  forecast: priceForecast.nullable(),
  /** Monthly medians (12 months) or daily modals (90 days) shown before the forecast. */
  history: z.array(z.object({ period: z.string(), price: rupees })),
  mspRsPerQtl: rupees.optional(),
  source: z.literal('agmarknet'),
});
export type MandiForecastRes = z.infer<typeof mandiForecastRes>;

/** GET /v1/mandi/compare?district=&commodity= */
export const mandiCompareRes = z.object({
  commodity: z.string(),
  district: z.array(mandiPrice),
  stateTop: z.array(mandiPrice.extend({ districtLgd: lgdCode })).max(3),
});
export type MandiCompareRes = z.infer<typeof mandiCompareRes>;

/** GET /v1/plans/:planId/projection */
export const projectionRes = z.object({ projection: cropProjection });
export type ProjectionRes = z.infer<typeof projectionRes>;

/** GET /v1/admin/health (C11 "Data health"): staff only; no personal data. */
export const adminHealthRes = z.object({
  mandiImport: z
    .object({
      startedAt: z.string(),
      finishedAt: z.string().nullable(),
      ok: z.boolean(),
      rows: z.number().int().nonnegative(),
      matchedPct: z.number(),
      districts: z.number().int().nonnegative(),
      unmatched: z.array(z.object({ pair: z.string(), rows: z.number().int() })).max(10),
      failures: z.array(z.string()),
    })
    .nullable(),
  /** An import still running (cron slices), if any. */
  mandiRunning: z
    .object({ date: z.string(), phase: z.string(), page: z.number().int() })
    .nullable(),
  mandiMarkets30d: z.number().int().nonnegative(),
  latestPriceDate: z.string().nullable(),
  placesVersion: z.string().nullable(),
  gpsDataLoaded: z.boolean(),
  forecastWritesToday: z.number().int().nonnegative(),
  forecastWriteCap: z.number().int().positive(),
  contentVersion: z.string().nullable(),
  /** Phase 2 P0 (D14): rows our jobs wrote to D1 today, against the daily budget. */
  d1WritesToday: z.number().int().nonnegative().optional(),
  d1WriteBudget: z.number().int().positive().optional(),
  /** Pilot districts whose data jobs run (status live or next). */
  pilotDataDistricts: z.number().int().nonnegative().optional(),
  /** Rows of the last import left out because their district is not a pilot data district. */
  mandiSkipped: z.number().int().nonnegative().optional(),
  /** M8: active models whose inputs drifted from training at the last weekly check. */
  mlDriftFlagged: z.array(z.string()).optional(),
});
export type AdminHealthRes = z.infer<typeof adminHealthRes>;

/**
 * GET /v1/weather/:cell (A20): the forecast of a plot's H3 cell when `weatherCells/{cell}` does not
 * exist yet (a plot added since the last scan). The Worker fetches MET Norway once, writes the cell
 * and adds it to the scan list. Signed-in farmers; at most 10 fetches a day each.
 */
export const weatherCellRes = z.object({
  cell: z.string().min(1),
  days: z.array(daySummary).max(10),
  fetchedAt: z.string(),
});
export type WeatherCellRes = z.infer<typeof weatherCellRes>;

// ------------------------------------------------------------------ K1 ML and data (console)

/** One uploaded model file (KV `ml:registry`, written by content:publish). No personal data. */
export const mlRegistryEntry = z.object({
  model: modelId,
  modelVersion: z.string().min(1),
  trainedAt: z.string(),
  dataVersion: z.string(),
  serverOnly: z.boolean(),
  /** As the training script wrote them (MAE, coverage, baseline's, states won…). */
  metrics: z.record(z.string(), z.number()),
  nodes: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
});
export type MlRegistryEntry = z.infer<typeof mlRegistryEntry>;

/** GET /v1/admin/ml (staff): model registry, what is live, feature store status, usage, outlook. */
export const adminMlRes = z.object({
  registry: z.array(mlRegistryEntry),
  /** Model id → active trained version (absent: the baseline answers). */
  active: z.record(z.string(), z.string()),
  /** Model id → baseline version. */
  baselines: z.record(z.string(), z.string()),
  /** Models the Worker can serve trained today. */
  served: z.array(modelId),
  /** D1 feature store (M1): rows and freshness per table; null when the table is not loaded. */
  data: z.object({
    cellFeatures: z.object({ rows: z.number().int(), builtAt: z.string().nullable() }).nullable(),
    districtCropStats: z
      .object({ rows: z.number().int(), lastYear: z.number().int().nullable() })
      .nullable(),
    outlookHistory: z
      .object({ rows: z.number().int(), lastMonth: z.string().nullable() })
      .nullable(),
  }),
  /** D1 ml_runs, last 7 days (M6). */
  usage: z.array(
    z.object({
      date: z.string(),
      model: z.string(),
      modelVersion: z.string(),
      predictions: z.number().int(),
      baselineUsed: z.number().int(),
      missingInputs: z.number().int(),
    }),
  ),
  /** The founder's seasonal outlook entry (C13), if any; it wins over the automatic one while recent. */
  outlook: seasonOutlook.nullable(),
  /** The newest automatic outlook month in D1 (NOAA ONI / DMI). */
  outlookAuto: z
    .object({
      month: z.string(),
      enso: z.string().nullable(),
      oni: z.number().nullable(),
      iod: z.number().nullable(),
    })
    .nullable(),
  /** M8: the weekly drift check of each active trained model (null before the first run). */
  drift: z
    .object({
      computedAt: z.string(),
      models: z.record(
        z.string(),
        z.object({
          modelVersion: z.string(),
          rows: z.number().int().nonnegative(),
          flagged: z.boolean(),
          top: z.array(z.object({ feature: z.string(), psi: z.number() })),
        }),
      ),
    })
    .nullable()
    .optional(),
  /** M8: realised vs predicted and farmer feedback per model version, all months so far. */
  outcomes: z
    .array(
      z.object({
        model: z.string(),
        modelVersion: z.string(),
        harvests: z.number().int().nonnegative(),
        /** Share of actual values inside the predicted P10–P90 range; null without harvests. */
        coverage: z.number().min(0).max(1).nullable(),
        /** Mean |actual − P50|: qtl/acre for yield, ₹/qtl for price. */
        meanAbsError: z.number().nullable(),
        feedback: z.object({
          yes: z.number().int(),
          partly: z.number().int(),
          no: z.number().int(),
        }),
      }),
    )
    .optional(),
});
export type AdminMlRes = z.infer<typeof adminMlRes>;

/** POST /v1/admin/ml/active (admin): make a trained version live, or `null` to go back to the baseline. */
export const mlActiveReq = z.object({
  model: modelId,
  modelVersion: z.string().min(1).max(80).nullable(),
});
export type MlActiveReq = z.infer<typeof mlActiveReq>;

/** PUT /v1/admin/ml/outlook (admin): the seasonal outlook entry; `null` removes it. */
export const mlOutlookReq = z.object({ outlook: seasonOutlook.nullable() });
export type MlOutlookReq = z.infer<typeof mlOutlookReq>;

// ------------------------------------------------------------------ A28 partner mode (§10.2)

/** Partner radius choices (km); the Worker turns centre + radius into H3 res-7 service cells. */
export const PARTNER_RADII_KM = [5, 10, 20] as const;

/** POST /v1/partners/apply (signed in): a partner application, saved `pending` for staff to verify (C17). */
export const partnerApplyReq = z.object({
  name: z.string().trim().min(1).max(80),
  phone: e164,
  skills: z.array(bookingService).min(1).max(4),
  machines: z.array(z.string().min(1).max(40)).max(20).default([]),
  /** Centre of the service area (a plot or the phone's location); not stored, only its cells. */
  centre: latLngSchema,
  radiusKm: z.union([z.literal(5), z.literal(10), z.literal(20)]),
  workingHours: z.object({ from: hhmm, to: hhmm }).optional(),
  upiId: upiId.optional(),
});
export type PartnerApplyReq = z.infer<typeof partnerApplyReq>;
export const partnerApplyRes = z.object({ partnerId: z.string(), status: z.enum(['pending', 'active', 'suspended']), cells: z.number().int() });

/** GET /v1/bookings/offers (partner): open jobs rung to me, without the farmer's phone or exact spot. */
export const bookingOffer = z.object({
  id: z.string(),
  service: bookingService,
  workType: z.string(),
  date: localDate,
  slot: z.enum(BOOKING_SLOTS),
  time: hhmm.optional(),
  quantity: z.object({ hours: z.number().optional(), acres: z.number().optional(), workers: z.number().int().optional() }).optional(),
  machineType: z.string().optional(),
  estimate: z.object({ minRs: rupees, maxRs: rupees, feeRs: rupees }).optional(),
  /** Rough distance from my nearest service cell (H3 steps × ~2.4 km). */
  distanceKm: z.number().nonnegative(),
  /** ISO time the current round ends (after that the job may go to others). */
  roundEndsAt: z.string().optional(),
});
export type BookingOffer = z.infer<typeof bookingOffer>;
export const bookingOffersRes = z.object({ offers: z.array(bookingOffer) });

/** POST /v1/bookings/:id/status (assigned partner): forward only; `done` needs the price. */
export const bookingStatusReq = z.object({
  status: z.enum(BOOKING_STATUSES),
  priceRs: rupees.nonnegative().max(10_000_000).optional(),
});
export type BookingStatusReq = z.infer<typeof bookingStatusReq>;

/** POST /v1/admin/partners/:id/status (approver, C17): verify (`active`) or pause (`suspended`). Sets the claims. */
export const partnerStatusReq = z.object({ status: z.enum(['active', 'suspended']) });
export type PartnerStatusReq = z.infer<typeof partnerStatusReq>;

// ------------------------------------------------------------------ B18 marketplace (§9.1–9.3)

const h3CellStr = z.string().regex(/^[0-9a-f]{15}$/);

/** POST /v1/listings (seller): the Worker copies village, district and H3 cell from the plot or profile. */
export const listingReq = z.object({
  category: z.enum(LISTING_CATEGORIES),
  itemKey: z.string().trim().min(1).max(40),
  cropId: z.string().max(40).optional(),
  plotId: z.string().max(128).optional(),
  quantity: z.number().positive().max(1_000_000),
  unit: z.enum(LISTING_UNITS),
  priceRsPerUnit: rupees.positive(),
  availableFrom: localDate,
  availableTo: localDate,
  delivery: z.enum(['pickup', 'delivery', 'both']),
  radiusKm: z.number().positive().max(100),
  organic: z.boolean().default(false),
  grade: z.string().trim().max(20).optional(),
});
export type ListingReq = z.infer<typeof listingReq>;
export const listingRes = z.object({ id: z.string(), status: z.enum(['active', 'paused', 'sold', 'expired']) });

/** PATCH /v1/listings/:id (seller): quantity, price, dates or status. */
export const listingPatchReq = z
  .object({
    quantity: z.number().positive().max(1_000_000),
    priceRsPerUnit: rupees.positive(),
    availableTo: localDate,
    status: z.enum(['active', 'paused', 'sold']),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

/**
 * GET /v1/market/catalogue?cell=<h3 res 7>&km=<10|25|50> (any signed-in user): active listings
 * within about `km` of the buyer (default 10) from the D1 mirror. Never a seller's name, phone, id
 * or exact place: only the village and a ring.
 */
export const CATALOGUE_KM = [10, 25, 50] as const;
export type CatalogueKm = (typeof CATALOGUE_KM)[number];
export const catalogueKm = z.coerce
  .number()
  .refine((n): n is CatalogueKm => (CATALOGUE_KM as readonly number[]).includes(n), 'Choose 10, 25 or 50 km')
  .default(10);
export const catalogueItem = z.object({
  id: z.string(),
  category: z.enum(LISTING_CATEGORIES),
  itemKey: z.string(),
  cropId: z.string().optional(),
  quantity: z.number(),
  unit: z.enum(LISTING_UNITS),
  priceRsPerUnit: rupees,
  availableFrom: localDate,
  availableTo: localDate,
  delivery: z.enum(['pickup', 'delivery', 'both']),
  organic: z.boolean(),
  grade: z.string().optional(),
  village: z.string(),
  /** H3 steps from the buyer's cell (0 = same cell; ~2.4 km a step). */
  ring: z.number().int().nonnegative(),
});
export type CatalogueItem = z.infer<typeof catalogueItem>;
export const catalogueRes = z.object({ items: z.array(catalogueItem) });

/** POST /v1/orders (buyer): items from the catalogue; contact kept private until a seller accepts. */
export const orderReq = z.object({
  items: z.array(z.object({ listingId: z.string().min(1).max(128), qty: z.number().positive().max(1_000_000) })).min(1).max(20),
  buyerCell: h3CellStr,
  buyerVillageId: z.string().max(20).optional(),
  buyerName: z.string().trim().min(1).max(80),
  buyerPhone: e164,
});
export type OrderReq = z.infer<typeof orderReq>;
export const orderRes = z.object({ id: z.string(), status: z.enum(ORDER_STATUSES), offered: z.number().int() });

/** POST /v1/orders/:id/accept (seller): optional pickup landmark text. */
export const orderAcceptReq = z.object({ pickupNote: z.string().trim().max(200).optional() });

/** POST /v1/orders/:id/status: seller forward (ready → handed_over → paid); buyer cancel or rate. */
export const orderStatusReq = z.object({
  status: z.enum(['ready', 'handed_over', 'paid', 'cancelled', 'rated']),
  rating: z.number().int().min(1).max(5).optional(),
});
export type OrderStatusReq = z.infer<typeof orderStatusReq>;

// ------------------------------------------------------------------ B19 land (§11)

/**
 * GET /v1/land?district=&kind= : verified listings, public fields only (§11.3). The pin is the
 * village's map point (or the ~5 km² H3 cell centre), never the field; no owner name, record
 * number or boundary.
 */
export const landPublic = z.object({
  id: z.string(),
  kind: z.enum(LAND_LISTING_KINDS),
  areaAcres: z.number(),
  priceRs: rupees,
  priceUnit: z.enum(['total', 'per_acre', 'per_acre_year']),
  leaseYears: z.number().int().optional(),
  waterSources: z.array(waterSource),
  roadAccess: z.boolean().optional(),
  soilType: soilType.optional(),
  villageName: z.string(),
  districtId: z.string(),
  stateId: z.string(),
  pin: latLngSchema,
  verified: z.literal(true),
});
export type LandPublic = z.infer<typeof landPublic>;
export const landListRes = z.object({ items: z.array(landPublic) });

/** POST /v1/land/:id/interest : the interested person's name and phone stay private until the owner accepts. */
export const landInterestReq = z.object({
  kind: z.enum(['buy', 'lease_in']),
  message: z.string().trim().max(300).optional(),
  name: z.string().trim().min(1).max(80),
  phone: e164,
});
export type LandInterestReq = z.infer<typeof landInterestReq>;
/** POST /v1/land/interests/:id/answer (owner). */
export const landAnswerReq = z.object({ accept: z.boolean() });
/** POST /v1/admin/land/:id/verify (zone manager / admin) after checking the land record. */
export const landVerifyReq = z.object({ status: z.enum(['verified', 'rejected']), note: z.string().trim().max(500).optional() });
export type LandVerifyReq = z.infer<typeof landVerifyReq>;

/**
 * K2 (C25): GET /v1/admin/audit?before=<cursor>&action=<prefix> (admin only), newest first, 50 a
 * page. Rows hold ids, roles and counts only (TRD §12). `next` is the cursor for the page after.
 */
export const AUDIT_PAGE_SIZE = 50;
export const auditRow = z.object({
  id: z.string(),
  actorUid: z.string(),
  action: z.string(),
  target: z.string(),
  at: z.string(),
  meta: z.record(z.string(), z.unknown()),
});
export const auditListRes = z.object({ rows: z.array(auditRow), next: z.string().nullable() });
export type AuditRow = z.infer<typeof auditRow>;
export type AuditListRes = z.infer<typeof auditListRes>;
