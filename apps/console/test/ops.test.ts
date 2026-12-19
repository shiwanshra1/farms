import { describe, expect, it } from 'vitest';
import { buildQuote, buildRateCard, columnOf, dispatchActions, emptyLine, groupBookings, groupProjects, nearestPartners, nextStage, quoteLink, rateCardId, type BoardBooking, type BoardPartner } from '../src/features/ops/ops';

const b = (id: string, status: BoardBooking['status']): BoardBooking => ({ id, status, service: 'labour', workType: 'weeding', date: '2026-12-20', slot: 'morning', h3Cell: 'c0' });
const p = (id: string, cells: string[], patch: Partial<BoardPartner> = {}): BoardPartner => ({ id, name: id, phone: '+919800000000', skills: ['labour'], serviceCells: cells, status: 'active', available: true, jobsDone: 0, ...patch });

describe('C16 dispatch board', () => {
  it('maps statuses to New → Assigned → On the way → Done → Paid; cancelled leaves the board', () => {
    expect(['requested', 'dispatch', 'assigned', 'on_the_way', 'started', 'done', 'paid', 'rated', 'cancelled'].map((s) => columnOf(s as never))).toEqual(['new', 'new', 'assigned', 'on_the_way', 'on_the_way', 'done', 'paid', 'paid', null]);
    const g = groupBookings([b('1', 'requested'), b('2', 'done'), b('3', 'cancelled'), b('4', 'dispatch')]);
    expect(g.new.map((x) => x.id)).toEqual(['1', '4']);
    expect(g.done.map((x) => x.id)).toEqual(['2']);
  });
  it('nearest available verified partner first (ring = index in service cells), skill and cell must match', () => {
    const list = [
      p('far', ['x', 'y', 'c0']),
      p('near', ['c0', 'x']),
      p('busy', ['c0'], { available: false }),
      p('pending', ['c0'], { status: 'pending' }),
      p('machine', ['c0'], { skills: ['equipment'] }),
      p('elsewhere', ['x']),
      p('far2', ['x', 'y', 'c0'], { jobsDone: 9 }),
    ];
    expect(nearestPartners({ service: 'labour', h3Cell: 'c0' }, list).map((x) => [x.id, x.ring])).toEqual([['near', 0], ['far2', 2], ['far', 2]]);
  });
  it('actions by status', () => {
    expect(dispatchActions('dispatch')).toEqual({ assign: true, reschedule: true, cancel: true, markPaid: false });
    expect(dispatchActions('done')).toEqual({ assign: false, reschedule: false, cancel: false, markPaid: true });
    expect(dispatchActions('started').cancel).toBe(false);
  });
});

describe('C18 rate cards', () => {
  const form = { zoneId: 'z1', service: 'labour' as const, unit: 'worker_day' as const, workType: '', min: '400', max: '500', feeKind: 'pct' as const, feeValue: '5' };
  it('builds the doc under the id the Worker reads', () => {
    expect(rateCardId('z1', 'equipment', 'hour')).toBe('z1_equipment_hour');
    expect(buildRateCard(form)).toEqual({ ok: true, id: 'z1_labour_worker_day', doc: { zoneId: 'z1', service: 'labour', unit: 'worker_day', priceRs: { min: 400, max: 500 }, fee: { kind: 'pct', value: 5 } } });
  });
  it('refuses a bad price, fee or zone', () => {
    expect(buildRateCard({ ...form, max: '300' })).toEqual({ ok: false, error: 'price' });
    expect(buildRateCard({ ...form, feeValue: '60' })).toEqual({ ok: false, error: 'fee' });
    expect(buildRateCard({ ...form, feeKind: 'fixed', feeValue: '2.5' })).toEqual({ ok: false, error: 'fee' });
    expect(buildRateCard({ ...form, zoneId: ' ' })).toEqual({ ok: false, error: 'zone' });
  });
});

describe('C19 setup pipeline', () => {
  it('stages in order; closed is last', () => {
    expect(nextStage('survey')).toBe('design');
    expect(nextStage('care')).toBe('closed');
    expect(nextStage('closed')).toBeNull();
  });
  it('board by stage with ₹ value from the quote', () => {
    const quote = { lines: [{ item: 'Kit', qty: 1, unitRs: 1000 }], totalRs: 1000, subsidyRs: 0, validTill: '2027-01-01', status: 'sent' as const };
    const g = groupProjects([
      { id: 'a', kind: 'drip', stage: 'quote', farmerId: 'f1', quote },
      { id: 'b', kind: 'drip', stage: 'quote', farmerId: 'f2', quote: { ...quote, totalRs: 2500 } },
      { id: 'c', kind: 'poultry', stage: 'survey', farmerId: 'f3' },
    ]);
    expect(g.quote.valueRs).toBe(3500);
    expect(g.survey).toEqual({ items: [expect.objectContaining({ id: 'c' })], valueRs: 0 });
  });
  it('quote builder: totals, subsidy, blank rows skipped, bad rows refused', () => {
    const r = buildQuote([{ item: 'Drip kit', qty: '2', unitRs: '30000', subsidyRs: '20000' }, { item: 'Labour', qty: '1.5', unitRs: '3000', subsidyRs: '' }, emptyLine()], '2027-01-15');
    expect(r).toEqual({ ok: true, quote: { lines: [{ item: 'Drip kit', qty: 2, unitRs: 30000, subsidyRs: 20000 }, { item: 'Labour', qty: 1.5, unitRs: 3000 }], totalRs: 64500, subsidyRs: 20000, validTill: '2027-01-15', status: 'sent' } });
    expect(buildQuote([emptyLine()], '2027-01-15')).toEqual({ ok: false, error: 'lines' });
    expect(buildQuote([{ item: 'Kit', qty: '0', unitRs: '5', subsidyRs: '' }], '2027-01-15')).toEqual({ ok: false, error: 'lines' });
    expect(buildQuote([{ item: 'Kit', qty: '1', unitRs: '5', subsidyRs: '9' }], '2027-01-15')).toEqual({ ok: false, error: 'subsidy' });
    expect(buildQuote([{ item: 'Kit', qty: '1', unitRs: '5', subsidyRs: '' }], 'soon')).toEqual({ ok: false, error: 'date' });
    expect(quoteLink('sp1')).toBe('anvaddya://setup/project/sp1');
  });
});
