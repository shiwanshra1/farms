import { newServiceRequest, roundCoord, SERVICE_REQUEST_DETAILS_MAX, type ServiceRequestType } from '@anvaddya/shared';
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

/** Types the farmer may pick in F25 (the tiles plus insurance help, which F35 opens). */
export const FORM_TYPES: ServiceRequestType[] = [...SEVA_TILES.map((t) => t.type), 'insurance_help'];

/** "How much" in F25 depends on the service (PRD §6.4A). */
export type QuantityKind = 'labour' | 'acres' | 'none';
export function quantityKind(type: ServiceRequestType): QuantityKind {
  if (type === 'labour') return 'labour';
  if (['equipment', 'drone', 'integrated_farm', 'hydroponics', 'drip', 'farmhouse'].includes(type)) return 'acres';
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
export function buildRequest(f: RequestForm, p: Profile): { ok: true; data: Record<string, unknown> } | { ok: false; error: FormError } {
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
    location: { lat: roundCoord(f.where.lat), lng: roundCoord(f.where.lng), accuracyM: Math.round(f.where.accuracyM) },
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
  // Same checks as the rules, so a bad form never reaches Firestore.
  newServiceRequest.omit({ createdAt: true, updatedAt: true }).parse(data);
  return { ok: true, data };
}

/** The next 7 days from today (IST YYYY-MM-DD), for the date chips. */
export function nextDays(today: string, n = 7): string[] {
  const t = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(t + i * 86_400_000).toISOString().slice(0, 10));
}
