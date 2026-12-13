import {
  newServiceRequest,
  roundCoord,
  SERVICE_REQUEST_DETAILS_MAX,
  type ServiceRequestType,
} from '@anvaddya/shared';
import type { IconName } from '@/components/Icon';

/** F24 tiles in PRD order (icon + word). Each opens F25 with the type preselected. */
export const SEVA_TILES: { type: ServiceRequestType; icon: IconName }[] = [
  { type: 'labour', icon: 'account-group' },
  { type: 'equipment', icon: 'tractor' },
  { type: 'drone', icon: 'quadcopter' },
  { type: 'integrated_farm', icon: 'barn' },
  { type: 'hydroponics', icon: 'water-pump' },
  { type: 'drip', icon: 'water-outline' },
  { type: 'farmhouse', icon: 'home-variant-outline' },
  { type: 'expert_visit', icon: 'account-tie' },
  { type: 'scheme_help', icon: 'file-document-multiple-outline' },
  { type: 'other', icon: 'dots-horizontal-circle-outline' },
];

/** UX 1.1 §5.6: the Seva grid in sections (icon + word + one line). */
export const SEVA_SECTIONS: {
  key: 'help' | 'build' | 'land' | 'paperwork';
  tiles: { type: ServiceRequestType; icon: IconName }[];
}[] = [
  {
    key: 'help',
    tiles: [
      { type: 'labour', icon: 'account-group' },
      { type: 'equipment', icon: 'tractor' },
      { type: 'drone', icon: 'quadcopter' },
      { type: 'expert_visit', icon: 'account-tie' },
    ],
  },
  {
    key: 'build',
    tiles: [
      { type: 'drip', icon: 'water-outline' },
      { type: 'integrated_farm', icon: 'barn' },
      { type: 'hydroponics', icon: 'water-pump' },
      { type: 'farmhouse', icon: 'home-variant-outline' },
    ],
  },
  {
    key: 'land',
    tiles: [
      { type: 'land_sell', icon: 'home-export-outline' },
      { type: 'land_buy', icon: 'home-search-outline' },
      { type: 'land_lease_out', icon: 'file-sign' },
      { type: 'land_lease_in', icon: 'key-outline' },
    ],
  },
  {
    key: 'paperwork',
    tiles: [
      { type: 'scheme_help', icon: 'file-document-multiple-outline' },
      { type: 'insurance_help', icon: 'shield-check-outline' },
      { type: 'other', icon: 'dots-horizontal-circle-outline' },
    ],
  },
];

export const LAND_TYPES = [
  'land_sell',
  'land_buy',
  'land_lease_in',
  'land_lease_out',
] as const satisfies readonly ServiceRequestType[];
export type LandType = (typeof LAND_TYPES)[number];
export const isLand = (t: ServiceRequestType): t is LandType =>
  (LAND_TYPES as readonly string[]).includes(t);
/** Sell / lease out describe the farmer's own land; buy / lease in describe what they want. */
export const offersLand = (t: LandType) => t === 'land_sell' || t === 'land_lease_out';

/** The land part of F25 (UX 1.1 §5.7); text as typed, turned into numbers by `buildLand`. */
export interface LandForm {
  area: string;
  areaMin: string;
  areaMax: string;
  price: string;
  purpose: 'farming' | 'farmhouse' | 'other' | null;
  waterSource: 'canal' | 'tubewell' | 'borewell' | 'pond' | 'rainfed' | null;
  roadAccess: boolean | null;
  docsReady: 'yes' | 'no' | 'not_sure' | null;
}
export const emptyLand = (): LandForm => ({
  area: '',
  areaMin: '',
  areaMax: '',
  price: '',
  purpose: null,
  waterSource: null,
  roadAccess: null,
  docsReady: null,
});

/** The `land` map, only the fields the farmer filled (every field is optional). */
export function buildLand(type: LandType, f: LandForm): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  const price = num(f.price);
  if (offersLand(type)) {
    const a = num(f.area);
    if (a) out.areaAcres = a;
    if (f.waterSource) out.waterSource = f.waterSource;
    if (f.roadAccess !== null) out.roadAccess = f.roadAccess;
    if (f.docsReady) out.docsReady = f.docsReady;
  } else {
    const lo = num(f.areaMin);
    const hi = num(f.areaMax);
    if (lo) out.areaMinAcres = lo;
    if (hi) out.areaMaxAcres = hi;
    if (f.purpose) out.purpose = f.purpose;
  }
  if (price) {
    out.priceRs = Math.round(price);
    out.priceUnit =
      type === 'land_lease_out' || type === 'land_lease_in' ? 'per_acre_year' : 'total';
  }
  return Object.keys(out).length ? out : undefined;
}

/** Types the farmer may pick in F25 (the tiles plus insurance help, which F35 opens). */
export const FORM_TYPES: ServiceRequestType[] = [
  ...SEVA_TILES.map((t) => t.type),
  'insurance_help',
];

/** "How much" in F25 depends on the service (PRD §6.4A). */
export type QuantityKind = 'labour' | 'acres' | 'none';
export function quantityKind(type: ServiceRequestType): QuantityKind {
  if (type === 'labour') return 'labour';
  if (['equipment', 'drone', 'integrated_farm', 'hydroponics', 'drip', 'farmhouse'].includes(type))
    return 'acres';
  return 'none';
}

/** An Indian 10-digit mobile (optionally with 0, 91 or +91) or any E.164 number; else null. */
export function toE164(input: string): string | null {
  const s = input.replace(/[\s()-]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(s)) return s;
  const d = s.replace(/^(\+?91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}

const num = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};

export interface RequestForm {
  type: ServiceRequestType;
  where: { lat: number; lng: number; accuracyM: number; plotId?: string } | null;
  date: string | null;
  flexible: boolean;
  hours: string;
  workers: string;
  acres: string;
  details: string;
  phone: string;
  refId?: string;
  land?: LandForm;
}

export type FormError = 'where' | 'phone' | 'details';

export interface Profile {
  farmerId: string;
  zoneId?: string | null;
  districtId?: string | null;
  stateId?: string | null;
}

/**
 * The serviceRequests document F25 writes (without timestamps), or the first problem.
 * Location stored to 5 decimals; optional fields left out when empty (the rules check keys).
 */
export function buildRequest(
  f: RequestForm,
  p: Profile,
): { ok: true; data: Record<string, unknown> } | { ok: false; error: FormError } {
  if (!f.where) return { ok: false, error: 'where' };
  const phone = toE164(f.phone);
  if (!phone) return { ok: false, error: 'phone' };
  const details = f.details.trim();
  if (details.length > SERVICE_REQUEST_DETAILS_MAX) return { ok: false, error: 'details' };
  const kind = quantityKind(f.type);
  const workers = num(f.workers);
  const quantity =
    kind === 'labour'
      ? { hours: num(f.hours), workers: workers ? Math.round(workers) : undefined }
      : kind === 'acres'
        ? { acres: num(f.acres) }
        : {};
  const q = Object.fromEntries(Object.entries(quantity).filter(([, v]) => v !== undefined));
  const data: Record<string, unknown> = {
    farmerId: p.farmerId,
    type: f.type,
    location: {
      lat: roundCoord(f.where.lat),
      lng: roundCoord(f.where.lng),
      accuracyM: Math.round(f.where.accuracyM),
    },
    flexible: f.flexible,
    callPhone: phone,
    status: 'sent',
    emailStatus: 'pending',
    emailAttempts: 0,
    schemaVersion: 1,
  };
  if (p.zoneId) data.zoneId = p.zoneId;
  if (f.where.plotId) data.plotId = f.where.plotId;
  if (p.districtId) data.districtId = p.districtId;
  if (p.stateId) data.stateId = p.stateId;
  if (f.date && !f.flexible) data.date = f.date;
  if (Object.keys(q).length) data.quantity = q;
  if (details) data.details = details;
  if (f.refId) data.refId = f.refId;
  if (isLand(f.type) && f.land) {
    const land = buildLand(f.type, f.land);
    if (land) data.land = land;
  }
  // Same checks as the rules, so a bad form never reaches Firestore.
  newServiceRequest.omit({ createdAt: true, updatedAt: true }).parse(data);
  return { ok: true, data };
}

/** The next 7 days from today (IST YYYY-MM-DD), for the date chips. */
export function nextDays(today: string, n = 7): string[] {
  const t = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) =>
    new Date(t + i * 86_400_000).toISOString().slice(0, 10),
  );
}
