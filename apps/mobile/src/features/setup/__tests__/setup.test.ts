import { buildSurvey, catalogue, emptySurvey, paidSoFar, quoteRows, stageIndex, toggleDate } from '../setup';

const L = (s: string) => ({ hi: s, en: s });
const item = (kind: string) => ({ kind, title: L(kind), what: L(kind), costRs: { min: 1, max: 2 }, unit: L('u') });

describe('setup catalogue and project helpers (A29)', () => {
  it('keeps only known kinds in the app order', () => {
    expect(catalogue([item('poultry'), item('pool'), item('drip')]).map((i) => i.kind)).toEqual(['drip', 'poultry']);
    expect(catalogue(undefined)).toEqual([]);
  });
  it('stages: closed sits after the last step', () => {
    expect(stageIndex('survey')).toBe(0);
    expect(stageIndex('care')).toBe(5);
    expect(stageIndex('closed')).toBe(6);
  });
  it('quote rows: amount per line; pay = total − subsidy', () => {
    const q = quoteRows({ lines: [{ item: 'Drip kit', qty: 2, unitRs: 30000, subsidyRs: 20000 }, { item: 'Labour', qty: 1, unitRs: 5000 }], totalRs: 65000, subsidyRs: 20000, validTill: '2027-01-15', status: 'sent' });
    expect(q.rows.map((r) => r.amountRs)).toEqual([60000, 5000]);
    expect(q.payRs).toBe(45000);
    expect(paidSoFar({ payments: [{ amountRs: 1000, at: new Date(), method: 'upi', confirmedBy: 'staff' }, { amountRs: 500, at: new Date(), method: 'cash', confirmedBy: 'staff' }] })).toBe(1500);
  });
  it('dates: up to 3, toggle off', () => {
    let d: string[] = [];
    for (const x of ['2026-12-23', '2026-12-21', '2026-12-22', '2026-12-24']) d = toggleDate(d, x);
    expect(d).toEqual(['2026-12-21', '2026-12-22', '2026-12-23']);
    expect(toggleDate(d, '2026-12-22')).toEqual(['2026-12-21', '2026-12-23']);
  });
  it('builds the survey doc the rules accept', () => {
    expect(buildSurvey('drip', { ...emptySurvey(), plotId: 'p1', dates: ['2026-12-22'], notes: '  two acres ' }, { farmerId: 'f1', zoneId: 'z1' })).toEqual({
      farmerId: 'f1', zoneId: 'z1', kind: 'drip', plotId: 'p1', stage: 'survey', preferredDates: ['2026-12-22'], notes: 'two acres', payments: [], schemaVersion: 1,
    });
    expect(buildSurvey('poultry', emptySurvey(), { farmerId: 'f1', zoneId: null })).toEqual({ farmerId: 'f1', kind: 'poultry', stage: 'survey', payments: [], schemaVersion: 1 });
  });
});
