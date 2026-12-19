import {
  rateCard,
  SETUP_STAGES,
  type BOOKING_STATUSES,
  type RATE_UNITS,
  type Booking,
  type BookingService,
  type Partner,
  type RateCard,
  type SetupProject,
} from '@anvaddya/shared';

/** Board page size: every board reads at most this many docs per page (C16, C17, C19). */
export const PAGE_SIZE = 25;

// ---------------------------------------------------------------- C16 bookings dispatch

export const DISPATCH_COLUMNS = ['new', 'assigned', 'on_the_way', 'done', 'paid'] as const;
export type DispatchColumn = (typeof DISPATCH_COLUMNS)[number];
type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Board New → Assigned → On the way → Done → Paid. Rated counts as paid; cancelled leaves the board. */
export function columnOf(status: BookingStatus): DispatchColumn | null {
  switch (status) {
    case 'requested':
    case 'dispatch':
      return 'new';
    case 'assigned':
      return 'assigned';
    case 'on_the_way':
    case 'started':
      return 'on_the_way';
    case 'done':
      return 'done';
    case 'paid':
    case 'rated':
      return 'paid';
    default:
      return null;
  }
}

export type BoardBooking = Pick<Booking, 'service' | 'workType' | 'date' | 'slot' | 'status' | 'h3Cell'> &
  Partial<Pick<Booking, 'zoneId' | 'partnerId' | 'partnerName' | 'priceRs' | 'estimate' | 'quantity' | 'payerMark'>> & { id: string };

export function groupBookings(items: BoardBooking[]): Record<DispatchColumn, BoardBooking[]> {
  const out = Object.fromEntries(DISPATCH_COLUMNS.map((c) => [c, [] as BoardBooking[]])) as Record<DispatchColumn, BoardBooking[]>;
  for (const b of items) {
    const c = columnOf(b.status);
    if (c) out[c].push(b);
  }
  return out;
}

export type BoardPartner = Pick<Partner, 'name' | 'phone' | 'skills' | 'serviceCells' | 'status' | 'available' | 'jobsDone'> &
  Partial<Pick<Partner, 'rating' | 'machines' | 'radiusKm' | 'feesDueRs' | 'uid' | 'zoneId' | 'upiId'>> & { id: string };

/**
 * Nearest available verified partners for a booking: they offer the service and serve its cell.
 * The Worker stores service cells ring by ring from the partner's centre (h3 gridDisk order), so the
 * cell's index is the distance in rings: lower is nearer. Ties: more jobs done, then name.
 */
export function nearestPartners(b: Pick<Booking, 'service' | 'h3Cell'>, partners: BoardPartner[], max = 5): (BoardPartner & { ring: number })[] {
  return partners
    .filter((p) => p.status === 'active' && p.available && p.skills.includes(b.service))
    .map((p) => ({ ...p, ring: p.serviceCells.indexOf(b.h3Cell) }))
    .filter((p) => p.ring >= 0)
    .sort((x, y) => x.ring - y.ring || y.jobsDone - x.jobsDone || x.name.localeCompare(y.name))
    .slice(0, max);
}

/** The staff assign write (rules: zone staff dispatch). */
export const assignPatch = (p: Pick<BoardPartner, 'id' | 'name' | 'phone' | 'upiId'>) => ({ status: 'assigned' as const, partnerId: p.id, partnerName: p.name.split(' ')[0]!, partnerPhone: p.phone, ...(p.upiId ? { partnerUpi: p.upiId } : {}) });

/** What staff may do from each column. */
export function dispatchActions(status: BookingStatus): { assign: boolean; reschedule: boolean; cancel: boolean; markPaid: boolean } {
  const open = status === 'requested' || status === 'dispatch';
  return {
    assign: open,
    reschedule: open || status === 'assigned',
    cancel: open || status === 'assigned' || status === 'on_the_way',
    markPaid: status === 'done',
  };
}

// ---------------------------------------------------------------- C18 rate cards

/** The doc id the Worker reads when a job is done: `{zone}_{service}_{unit}`. */
export const rateCardId = (zoneId: string, service: BookingService, unit: (typeof RATE_UNITS)[number]) => `${zoneId}_${service}_${unit}`;

export interface RateCardForm {
  zoneId: string;
  service: BookingService;
  unit: (typeof RATE_UNITS)[number];
  workType: string;
  min: string;
  max: string;
  feeKind: 'pct' | 'fixed';
  feeValue: string;
}

export type RateCardError = 'zone' | 'price' | 'fee';

/** Validates the form; on success the doc (without timestamps) and its id. */
export function buildRateCard(f: RateCardForm): { ok: true; id: string; doc: Omit<RateCard, 'createdAt' | 'updatedAt' | 'schemaVersion'> } | { ok: false; error: RateCardError } {
  if (!f.zoneId.trim()) return { ok: false, error: 'zone' };
  const min = Number(f.min);
  const max = Number(f.max);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min) return { ok: false, error: 'price' };
  const value = Number(f.feeValue);
  if (!Number.isFinite(value) || value < 0 || (f.feeKind === 'pct' && value > 50) || (f.feeKind === 'fixed' && !Number.isInteger(value))) return { ok: false, error: 'fee' };
  const doc = {
    zoneId: f.zoneId.trim(),
    service: f.service,
    ...(f.workType.trim() ? { workType: f.workType.trim().slice(0, 40) } : {}),
    unit: f.unit,
    priceRs: { min, max },
    fee: { kind: f.feeKind, value },
  };
  const parsed = rateCard.omit({ createdAt: true, updatedAt: true, schemaVersion: true }).safeParse(doc);
  if (!parsed.success) return { ok: false, error: 'price' };
  return { ok: true, id: rateCardId(doc.zoneId, f.service, f.unit), doc: parsed.data };
}

// ---------------------------------------------------------------- C19 setup pipeline

export const PIPELINE_COLUMNS = SETUP_STAGES;
type Stage = (typeof SETUP_STAGES)[number];

export const nextStage = (s: Stage): Stage | null => {
  const i = SETUP_STAGES.indexOf(s);
  return i >= 0 && i < SETUP_STAGES.length - 1 ? SETUP_STAGES[i + 1]! : null;
};

export type BoardProject = Pick<SetupProject, 'kind' | 'stage' | 'farmerId'> & Partial<Pick<SetupProject, 'zoneId' | 'quote' | 'payments' | 'notes' | 'preferredDates' | 'nextStep' | 'payerMark'>> & { id: string };

/** ₹ value of a project on the board: its quote total, or 0 before a quote. */
export const projectValue = (p: Pick<BoardProject, 'quote'>): number => p.quote?.totalRs ?? 0;

export function groupProjects(items: BoardProject[]): Record<Stage, { items: BoardProject[]; valueRs: number }> {
  const out = Object.fromEntries(SETUP_STAGES.map((s) => [s, { items: [] as BoardProject[], valueRs: 0 }])) as Record<Stage, { items: BoardProject[]; valueRs: number }>;
  for (const p of items) {
    out[p.stage].items.push(p);
    out[p.stage].valueRs += projectValue(p);
  }
  return out;
}

export interface QuoteLineForm {
  item: string;
  qty: string;
  unitRs: string;
  subsidyRs: string;
}
export const emptyLine = (item = ''): QuoteLineForm => ({ item, qty: '1', unitRs: '', subsidyRs: '' });

/** Quote builder: valid lines, total = Σ qty × unit (rounded), subsidy = Σ line subsidies (≤ total). */
export function buildQuote(lines: QuoteLineForm[], validTill: string): { ok: true; quote: NonNullable<SetupProject['quote']> } | { ok: false; error: 'lines' | 'date' | 'subsidy' } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validTill)) return { ok: false, error: 'date' };
  const out: NonNullable<SetupProject['quote']>['lines'] = [];
  for (const l of lines) {
    if (!l.item.trim() && !l.unitRs.trim()) continue;
    const qty = Number(l.qty);
    const unitRs = Number(l.unitRs);
    const subsidyRs = l.subsidyRs.trim() ? Number(l.subsidyRs) : 0;
    if (!l.item.trim() || !(qty > 0) || !Number.isInteger(unitRs) || unitRs < 0 || !Number.isInteger(subsidyRs) || subsidyRs < 0) return { ok: false, error: 'lines' };
    out.push({ item: l.item.trim().slice(0, 80), qty, unitRs, ...(subsidyRs ? { subsidyRs } : {}) });
  }
  if (!out.length || out.length > 50) return { ok: false, error: 'lines' };
  const totalRs = Math.round(out.reduce((s, l) => s + l.qty * l.unitRs, 0));
  const subsidyRs = out.reduce((s, l) => s + (l.subsidyRs ?? 0), 0);
  if (subsidyRs > totalRs) return { ok: false, error: 'subsidy' };
  return { ok: true, quote: { lines: out, totalRs, subsidyRs, validTill, status: 'sent' } };
}

/** The app link a farmer opens to see the quote (shared on WhatsApp by staff). */
export const quoteLink = (projectId: string) => `anvaddya://setup/project/${projectId}`;
