import { describe, expect, it } from 'vitest';
import { bookingUnit, feeOn, ledgerTotals, partnerEarnings, partnerNextStep, weekOf } from '../src/bookings';
import { partnerApplyReq } from '../src/api';

describe('A28 bookings money', () => {
  it('unit, fee and next step', () => {
    expect(bookingUnit({ service: 'labour' })).toBe('worker_day');
    expect(bookingUnit({ service: 'equipment', quantity: { acres: 2 } })).toBe('acre');
    expect(bookingUnit({ service: 'equipment', quantity: { hours: 3 } })).toBe('hour');
    expect(feeOn(1400, { kind: 'pct', value: 5 })).toBe(70);
    expect(feeOn(1400, { kind: 'fixed', value: 50 })).toBe(50);
    expect(feeOn(30, { kind: 'fixed', value: 50 })).toBe(30);
    expect(feeOn(1400, null)).toBe(0);
    expect(partnerNextStep('assigned')).toBe('on_the_way');
    expect(partnerNextStep('done')).toBe('paid');
    expect(partnerNextStep('paid')).toBeNull();
  });

  it('earnings from jobs equal the ledger totals for the same jobs', () => {
    const jobs = [
      { status: 'done' as const, priceRs: 1400, feeRs: 70 },
      { status: 'paid' as const, priceRs: 2200, feeRs: 50 },
      { status: 'rated' as const, priceRs: 600, feeRs: 30 },
      { status: 'started' as const },
      { status: 'cancelled' as const, priceRs: 999, feeRs: 9 },
    ];
    const ledger = [
      { source: 'booking' as const, grossRs: 1400, feeRs: 70, status: 'due' as const },
      { source: 'booking' as const, grossRs: 2200, feeRs: 50, status: 'paid' as const },
      { source: 'booking' as const, grossRs: 600, feeRs: 30, status: 'due' as const },
      { source: 'order' as const, grossRs: 5000, feeRs: 100, status: 'due' as const },
    ];
    expect(partnerEarnings(jobs)).toEqual({ jobs: 3, grossRs: 4200, feeRs: 150, netRs: 4050 });
    expect(ledgerTotals(ledger)).toEqual(partnerEarnings(jobs));
  });

  it('settlement week is the IST Monday', () => {
    expect(weekOf(new Date('2026-12-19T10:00:00Z'))).toBe('2026-12-14');
    // Sunday 23:00 UTC is Monday 04:30 IST.
    expect(weekOf(new Date('2026-12-20T23:00:00Z'))).toBe('2026-12-21');
  });

  it('an application needs a skill and one of the radius choices', () => {
    const ok = { name: 'Ravi', phone: '+919811111111', skills: ['labour'], centre: { lat: 25.7, lng: 84.1 }, radiusKm: 10 };
    expect(partnerApplyReq.safeParse(ok).success).toBe(true);
    expect(partnerApplyReq.safeParse({ ...ok, skills: [] }).success).toBe(false);
    expect(partnerApplyReq.safeParse({ ...ok, radiusKm: 50 }).success).toBe(false);
  });
});
