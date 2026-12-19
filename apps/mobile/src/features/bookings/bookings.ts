import { h3CellFor, type BookingService, type BookingStatus, type RateCard } from '@anvaddya/shared';

/**
 * A27 farmer bookings (§10.1). Pure: the form's choices, the price estimate from the zone rate
 * card, and what the farmer may do at each status. Work types are operational labels (not
 * agronomy), kept here until content carries them per service (proposed decision in app.md).
 */
export const WORK_TYPES: Record<BookingService, readonly string[]> = {
  labour: ['weeding', 'sowing', 'transplanting', 'harvesting', 'spraying', 'loading'],
  equipment: ['ploughing', 'rotavator', 'sowing', 'harvesting', 'threshing', 'transport'],
  drone: ['spraying'],
  expert_visit: ['crop_problem', 'soil', 'planning'],
};
export const MACHINES = ['tractor', 'rotavator', 'harvester', 'thresher', 'seed_drill', 'trolley'] as const;
export const SLOTS = ['now', 'morning', 'afternoon', 'full_day'] as const;
export const RATING_CHIPS = ['on_time', 'good_work', 'polite', 'fair_price', 'late', 'poor_work'] as const;

export interface BookingForm {
  service: BookingService;
  workType: string | null;
  date: string | null;
  slot: (typeof SLOTS)[number];
  hours: string;
  acres: string;
  workers: string;
  machineType: string | null;
  cropId: string | null;
  problem: string;
  phone: string;
  where: { lat: number; lng: number; plotId?: string } | null;
}

export const emptyBooking = (service: BookingService): BookingForm => ({
  service,
  workType: WORK_TYPES[service].length === 1 ? WORK_TYPES[service][0]! : null,
  date: null,
  slot: 'morning',
  hours: '',
  acres: '',
  workers: service === 'labour' ? '2' : '',
  machineType: null,
  cropId: null,
  problem: '',
  phone: '',
  where: null,
});

const num = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** What the rate card charges by, for this form: worker-days, hours, acres or a visit. */
export function quantityFor(f: Pick<BookingForm, 'service' | 'slot' | 'hours' | 'acres' | 'workers'>): { unit: RateCard['unit']; qty: number } | null {
  const days = f.slot === 'full_day' ? 1 : 0.5;
  switch (f.service) {
    case 'labour': {
      const w = num(f.workers);
      return w ? { unit: 'worker_day', qty: Math.round(w) * days } : null;
    }
    case 'equipment': {
      const a = num(f.acres);
      if (a) return { unit: 'acre', qty: a };
      const h = num(f.hours);
      return h ? { unit: 'hour', qty: h } : null;
    }
    case 'drone': {
      const a = num(f.acres);
      return a ? { unit: 'acre', qty: a } : null;
    }
    case 'expert_visit':
      return { unit: 'visit', qty: 1 };
  }
}

/** The price range and the platform fee line (§10.2, §10.4), or null with no matching rate card. */
export function estimate(
  cards: readonly Pick<RateCard, 'service' | 'unit' | 'workType' | 'priceRs' | 'fee'>[],
  f: Pick<BookingForm, 'service' | 'slot' | 'hours' | 'acres' | 'workers' | 'workType' | 'machineType'>,
): { minRs: number; maxRs: number; feeRs: number } | null {
  const q = quantityFor(f);
  if (!q) return null;
  const kind = f.machineType ?? f.workType ?? '';
  const fits = cards.filter((c) => c.service === f.service && c.unit === q.unit);
  const card = fits.find((c) => c.workType && c.workType === kind) ?? fits.find((c) => !c.workType);
  if (!card) return null;
  const minRs = Math.round(card.priceRs.min * q.qty);
  const maxRs = Math.round(card.priceRs.max * q.qty);
  const feeRs = card.fee.kind === 'pct' ? Math.round((maxRs * card.fee.value) / 100) : Math.round(card.fee.value);
  return { minRs, maxRs, feeRs };
}

export type BookingError = 'where' | 'workType' | 'date' | 'quantity' | 'machine' | 'phone';

/** The `bookings` doc to create (§10.1 step 3), or the first problem with the form. */
export function buildBooking(
  f: BookingForm,
  ctx: { farmerId: string; zoneId?: string | null; districtId?: string | null; estimate: ReturnType<typeof estimate> },
): { ok: true; data: Record<string, unknown> } | { ok: false; error: BookingError } {
  if (!f.where) return { ok: false, error: 'where' };
  if (!f.workType) return { ok: false, error: 'workType' };
  if (!f.date) return { ok: false, error: 'date' };
  const q = quantityFor(f);
  if (!q) return { ok: false, error: 'quantity' };
  if (f.service === 'equipment' && !f.machineType) return { ok: false, error: 'machine' };
  const digits = f.phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(digits)) return { ok: false, error: 'phone' };
  const round5 = (x: number) => Math.round(x * 1e5) / 1e5;
  const location = { lat: round5(f.where.lat), lng: round5(f.where.lng) };
  const quantity: Record<string, number> = {};
  if (f.service === 'labour') quantity.workers = Math.round(num(f.workers)!);
  if (num(f.hours) && f.service === 'equipment') quantity.hours = num(f.hours)!;
  if (num(f.acres) && (f.service === 'equipment' || f.service === 'drone')) quantity.acres = num(f.acres)!;
  const data: Record<string, unknown> = {
    farmerId: ctx.farmerId,
    service: f.service,
    location,
    h3Cell: h3CellFor(location),
    workType: f.workType,
    date: f.date,
    slot: f.slot,
    callPhone: `+91${digits}`,
    status: 'requested',
    broadcastRound: 0,
    offeredTo: [],
    schemaVersion: 1,
  };
  if (ctx.zoneId) data.zoneId = ctx.zoneId;
  if (ctx.districtId) data.districtId = ctx.districtId;
  if (f.where.plotId) data.plotId = f.where.plotId;
  if (Object.keys(quantity).length) data.quantity = quantity;
  if (f.service === 'equipment' && f.machineType) data.machineType = f.machineType;
  if ((f.service === 'drone' || f.service === 'expert_visit') && f.cropId) data.cropId = f.cropId;
  if ((f.service === 'drone' || f.service === 'expert_visit') && f.problem.trim()) data.problem = f.problem.trim().slice(0, 300);
  if (ctx.estimate) data.estimate = ctx.estimate;
  return { ok: true, data };
}

/** The live status steps the farmer sees (§10.1 step 5). */
export const STATUS_STEPS: readonly BookingStatus[] = ['requested', 'assigned', 'on_the_way', 'started', 'done', 'paid', 'rated'];

export function stepIndex(s: BookingStatus): number {
  if (s === 'dispatch') return 0;
  const i = STATUS_STEPS.indexOf(s);
  return i < 0 ? 0 : i;
}

/** Cancel: free before a partner is assigned; with a reason once assigned or on the way; not after. */
export function cancelRule(s: BookingStatus): 'free' | 'reason' | 'no' {
  if (s === 'requested' || s === 'dispatch') return 'free';
  if (s === 'assigned' || s === 'on_the_way') return 'reason';
  return 'no';
}

export const canRate = (s: BookingStatus) => s === 'done' || s === 'paid';
export const isOpen = (s: BookingStatus) => !['rated', 'cancelled'].includes(s);
