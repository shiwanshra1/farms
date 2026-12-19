import type { Booking, BookingStatus, LedgerEntry, RateCard } from './models';

/**
 * Bookings money and flow (§10.1, §10.4). Pure, shared by the Worker (writes the ledger when a
 * partner marks a job done) and the app (estimate, partner earnings), so the two always agree.
 */

/** The rate-card unit a booking is priced by. */
export function bookingUnit(b: Pick<Booking, 'service' | 'quantity'>): RateCard['unit'] {
  switch (b.service) {
    case 'labour':
      return 'worker_day';
    case 'equipment':
      return b.quantity?.acres ? 'acre' : 'hour';
    case 'drone':
      return 'acre';
    case 'expert_visit':
      return 'visit';
  }
}

/** The platform fee on a price: a share (rounded) or a fixed amount, never more than the price. */
export function feeOn(priceRs: number, fee: RateCard['fee'] | null | undefined): number {
  if (!fee) return 0;
  const raw = fee.kind === 'pct' ? Math.round((priceRs * fee.value) / 100) : Math.round(fee.value);
  return Math.max(0, Math.min(priceRs, raw));
}

/** The next statuses a partner may move a booking to (BOOKING_FLOW, forward only; `rated` is the farmer's). */
export const PARTNER_NEXT: Partial<Record<BookingStatus, readonly BookingStatus[]>> = {
  assigned: ['on_the_way', 'started', 'done'],
  on_the_way: ['started', 'done'],
  started: ['done'],
  done: ['paid'],
};

/** The one button a partner sees for the next step, or null when it is the farmer's turn. */
export function partnerNextStep(s: BookingStatus): BookingStatus | null {
  return PARTNER_NEXT[s]?.[0] ?? null;
}

/** Jobs a partner finished (counted once the work is done). */
const EARNED: readonly BookingStatus[] = ['done', 'paid', 'rated'];

export interface Earnings {
  jobs: number;
  grossRs: number;
  feeRs: number;
  netRs: number;
}

/** The partner's earnings from their jobs: gross price, platform fee, net (§10.2 Earnings). */
export function partnerEarnings(jobs: readonly Pick<Booking, 'status' | 'priceRs' | 'feeRs'>[]): Earnings {
  const done = jobs.filter((j) => EARNED.includes(j.status) && j.priceRs !== undefined);
  const grossRs = done.reduce((s, j) => s + (j.priceRs ?? 0), 0);
  const feeRs = done.reduce((s, j) => s + (j.feeRs ?? 0), 0);
  return { jobs: done.length, grossRs, feeRs, netRs: grossRs - feeRs };
}

/** The same totals from ledger entries (the staff view): what the earnings screen must match. */
export function ledgerTotals(entries: readonly Pick<LedgerEntry, 'source' | 'grossRs' | 'feeRs' | 'status'>[]): Earnings {
  const rows = entries.filter((e) => e.source === 'booking' && e.status !== 'waived');
  const grossRs = rows.reduce((s, e) => s + e.grossRs, 0);
  const feeRs = rows.reduce((s, e) => s + e.feeRs, 0);
  return { jobs: rows.length, grossRs, feeRs, netRs: grossRs - feeRs };
}

/** Monday (IST calendar day) of the week a moment falls in: the ledger's settlement week. */
export function weekOf(at: Date): string {
  const ist = new Date(at.getTime() + 5.5 * 3600_000);
  const day = (ist.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - day)).toISOString().slice(0, 10);
}
