import { buildBooking, cancelRule, canRate, emptyBooking, estimate, quantityFor, stepIndex } from '../bookings';

const card = (over: Record<string, unknown>) => ({ service: 'labour', unit: 'worker_day', priceRs: { min: 400, max: 500 }, fee: { kind: 'pct', value: 5 }, ...over }) as Parameters<typeof estimate>[0][number];

describe('A27 bookings', () => {
  it('quantity: worker-days by slot, acres before hours for machines, a visit for experts', () => {
    expect(quantityFor({ ...emptyBooking('labour'), workers: '3', slot: 'full_day' })).toEqual({ unit: 'worker_day', qty: 3 });
    expect(quantityFor({ ...emptyBooking('labour'), workers: '3', slot: 'morning' })).toEqual({ unit: 'worker_day', qty: 1.5 });
    expect(quantityFor({ ...emptyBooking('equipment'), acres: '2', hours: '4' })).toEqual({ unit: 'acre', qty: 2 });
    expect(quantityFor({ ...emptyBooking('equipment'), hours: '4' })).toEqual({ unit: 'hour', qty: 4 });
    expect(quantityFor({ ...emptyBooking('drone') })).toBeNull();
    expect(quantityFor(emptyBooking('expert_visit'))).toEqual({ unit: 'visit', qty: 1 });
  });

  it('estimate: range × quantity, % fee on the top of the range, the most specific card wins', () => {
    const f = { ...emptyBooking('labour'), workers: '3', slot: 'full_day' as const, workType: 'weeding' };
    expect(estimate([card({})], f)).toEqual({ minRs: 1200, maxRs: 1500, feeRs: 75 });
    const cards = [card({ service: 'equipment', unit: 'acre', priceRs: { min: 900, max: 1100 }, fee: { kind: 'fixed', value: 50 } }), card({ service: 'equipment', unit: 'acre', workType: 'harvester', priceRs: { min: 2000, max: 2500 }, fee: { kind: 'fixed', value: 100 } })];
    expect(estimate(cards, { ...emptyBooking('equipment'), acres: '2', machineType: 'tractor' })).toEqual({ minRs: 1800, maxRs: 2200, feeRs: 50 });
    expect(estimate(cards, { ...emptyBooking('equipment'), acres: '2', machineType: 'harvester' })).toEqual({ minRs: 4000, maxRs: 5000, feeRs: 100 });
    expect(estimate([], f)).toBeNull();
  });

  it('builds the doc: requested, round 0, nobody rung, 5-decimal location and its res-7 cell', () => {
    const f = { ...emptyBooking('labour'), workType: 'weeding', date: '2026-12-20', workers: '3', phone: '98765 43210', where: { lat: 25.7612345, lng: 84.1498765, plotId: 'p1' } };
    const r = buildBooking(f, { farmerId: 'f1', zoneId: 'z1', estimate: { minRs: 1, maxRs: 2, feeRs: 0 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ farmerId: 'f1', zoneId: 'z1', status: 'requested', broadcastRound: 0, offeredTo: [], plotId: 'p1', callPhone: '+919876543210', quantity: { workers: 3 }, location: { lat: 25.76123, lng: 84.14988 } });
    expect(String(r.data.h3Cell)).toMatch(/^87[0-9a-f]{13}$/);
    expect(r.data).not.toHaveProperty('machineType');
  });

  it('says what is missing first', () => {
    const base = { ...emptyBooking('equipment'), where: { lat: 25, lng: 84 }, workType: 'ploughing', date: '2026-12-20', acres: '1', phone: '9876543210' };
    expect(buildBooking({ ...base, where: null }, { farmerId: 'f', estimate: null })).toEqual({ ok: false, error: 'where' });
    expect(buildBooking({ ...base, acres: '' }, { farmerId: 'f', estimate: null })).toEqual({ ok: false, error: 'quantity' });
    expect(buildBooking(base, { farmerId: 'f', estimate: null })).toEqual({ ok: false, error: 'machine' });
    expect(buildBooking({ ...base, machineType: 'tractor', phone: '12345' }, { farmerId: 'f', estimate: null })).toEqual({ ok: false, error: 'phone' });
  });

  it('cancel and rate rules follow the status', () => {
    expect(cancelRule('requested')).toBe('free');
    expect(cancelRule('dispatch')).toBe('free');
    expect(cancelRule('assigned')).toBe('reason');
    expect(cancelRule('on_the_way')).toBe('reason');
    expect(cancelRule('started')).toBe('no');
    expect(canRate('done')).toBe(true);
    expect(canRate('started')).toBe(false);
    expect(stepIndex('dispatch')).toBe(0);
    expect(stepIndex('paid')).toBe(5);
  });
});
