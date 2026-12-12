import { addDays, adjustArea, cards, cropPlanDocs, newest, parseRec, planState, reasonKeys, splitArea, type Rec } from '../plan';

const ranked = (variantId: string, verdict: 'recommended' | 'good_backup' | 'good_add_on' | 'avoid') => ({
  variantId,
  cropId: variantId.split('-')[0]!,
  score: 60,
  fit: 'medium' as const,
  riskPct: 20,
  investmentPerAcre: 10000,
  returnPerAcre: 30000,
  careLevel: 'medium' as const,
  verdict,
  reasons: ['water_ok'],
});
const rec = (status: Rec['status'], createdMs = 1): Rec =>
  parseRec(
    `r${createdMs}`,
    {
      farmerId: 'f1',
      plotId: 'p1',
      targetSowDate: '2027-06-20',
      status,
      ranked: [ranked('maize-v', 'good_backup'), ranked('paddy-v', 'recommended'), ranked('moong-v', 'avoid')],
      mix: [{ variantId: 'paddy-v', share: 0.6 }],
      engineVersion: 'rec-1.0.0',
      schemaVersion: 1,
    },
    createdMs,
  )!;

describe('A8 plan logic', () => {
  it('state of the newest recommendation', () => {
    expect(planState(null)).toBe('none');
    expect(planState(rec('requested'))).toBe('pending');
    expect(planState(rec('draft'))).toBe('pending');
    expect(planState(rec('approved'))).toBe('ready');
    expect(planState(rec('sent'))).toBe('ready');
    expect(planState(rec('rejected'))).toBe('rejected');
    expect(newest([rec('draft', 1), rec('approved', 5), rec('draft', 3)])!.id).toBe('r5');
    expect(parseRec('x', { status: 'nonsense' }, 0)).toBeNull();
  });

  it('cards put the suggested mix first; reasons put risks first', () => {
    expect(cards(rec('approved')).map((c) => c.variantId)).toEqual(['paddy-v', 'maize-v', 'moong-v']);
    expect(reasonKeys(['soil_good', 'water_ok', 'risk_flood', 'margin_high'])).toEqual([
      'plan.reason_risk_flood',
      'plan.reason_water_ok',
      'plan.reason_soil_good',
      'plan.reason_margin_high',
    ]);
  });

  it('area split always sums to the plot', () => {
    expect(splitArea(1.65, [0.6, 0.4])).toEqual([0.99, 0.66]);
    const three = splitArea(1, [1, 1, 1]);
    expect(three.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(splitArea(2, [0, 0])).toEqual([1, 1]);
    let a = [1, 0.65];
    a = adjustArea(a, 0, 0.1, 1.65);
    expect(a).toEqual([1.1, 0.55]);
    a = adjustArea(a, 1, -10, 1.65); // cannot go below 0.1
    expect(a).toEqual([1.55, 0.1]);
    a = adjustArea(a, 0, 0.1, 1.65); // nothing left to take
    expect(a).toEqual([1.55, 0.1]);
    const b = adjustArea([0.5, 0.5, 0.65], 2, 0.3, 1.65);
    expect(b.reduce((x, y) => x + y, 0)).toBeCloseTo(1.65, 10);
    expect(b[2]).toBe(0.95);
  });

  it('crop plan docs validate with the shared schema', () => {
    const docs = cropPlanDocs('p1', [{ cropId: 'paddy', variantId: 'paddy-v', areaAcres: 1 }], '2027-06-20', 'v1', 'r1');
    expect(docs[0]).toMatchObject({ plotId: 'p1', status: 'active', sowDate: '2027-06-20', recommendationId: 'r1', contentVersion: 'v1' });
    expect(() => cropPlanDocs('p1', [{ cropId: 'x', variantId: 'y', areaAcres: 0 }], '2027-06-20', 'v1', undefined)).toThrow();
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});
