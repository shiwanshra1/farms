import { describe, expect, it } from 'vitest';
import { cropProjection as schema, type PriceForecast } from '@anvaddya/shared';
import { cropProjection, type ProjectionInput } from '../src/projection';

const stages = [
  { key: 'germination', name: { en: 'G', hi: 'G' }, fromDay: 0, toDay: 20, art: 'a' },
  { key: 'vegetative', name: { en: 'V', hi: 'V' }, fromDay: 21, toDay: 80, art: 'b' },
  { key: 'maturity', name: { en: 'M', hi: 'M' }, fromDay: 81, toDay: 120, art: 'c' },
];
const fc = (start: string, mids: number[], years = 6): PriceForecast => {
  const [y, m] = start.split('-').map(Number) as [number, number];
  return {
    method: 'seasonal-naive-trend@1', granularity: 'month', basis: 'district', commodity: 'Wheat', districtLgd: '126',
    asOf: '2026-11-30', lastPrice: mids[0]!, bestPeriod: null, yearsUsed: years,
    points: mids.map((mid, k) => {
      const i = y * 12 + m - 1 + k;
      return { period: `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, mid, p10: mid - 200, p90: mid + 200 };
    }),
  };
};
// Sown 15 Nov, 120 days → harvest window 6 Mar–20 Mar 2027.
const wheat: ProjectionInput = {
  planId: 'p1',
  plan: { cropId: 'wheat', variantId: 'wheat-up', sowDate: '2026-11-15', areaAcres: 2 },
  variant: { durationDays: 120, stages, costPerAcreRs: 15000, typicalYieldQtlPerAcre: 18 },
  forecast: fc('2026-12', [2400, 2450, 2500, 2300, 2500, 2700]),
  storable: true,
  maxStorageMonths: 3,
  today: '2026-12-14',
};

describe('cropProjection (UX 1.1 §10)', () => {
  it('storable crop with content costs: ranges, break-even, ROI, best month to sell', () => {
    const p = cropProjection(wheat)!;
    expect(schema.parse(p)).toBeTruthy();
    expect(p.growth).toMatchObject({ harvestFrom: '2027-03-08', harvestTo: '2027-03-22', stageKey: 'vegetative', progressPct: 24 });
    expect(p.investment).toEqual({ totalRs: 30000, items: [{ item: 'other', rs: 30000, source: 'content_default' }] });
    expect(p.yieldQtl).toEqual({ low: 28.8, mid: 36, high: 41.4 });
    expect(p.priceAtHarvest).toEqual({ low: 2100, mid: 2300, high: 2500 });
    expect(p.incomeRs).toEqual({ low: 60480, mid: 82800, high: 103500 });
    expect(p.profitRs.mid).toBe(52800);
    expect(p.breakEvenRsPerQtl).toBe(833);
    expect(p.roiPct).toBe(176);
    // Harvest in Mar at 2300; May 2700 less 2 months of storage (₹40) is ₹360 more.
    expect(p.bestSell).toEqual({ month: '2027-05', extraRsPerQtl: 360, extraPct: 15.7 });
    expect(p.confidence).toBe('medium');
    expect(p.placeholder).toBe(true);
  });

  it('no best month to sell when later months do not beat the storage cost', () => {
    const p = cropProjection({ ...wheat, forecast: fc('2026-12', [2400, 2450, 2500, 2400, 2410, 2420]) })!;
    expect(p.bestSell).toBeUndefined();
  });

  it('with the farmer’s own costs and state rows: sources tagged, higher confidence', () => {
    const p = cropProjection({
      ...wheat,
      plan: { ...wheat.plan, costs: { seed: 5000, labour: 12000 } },
      stateId: 'up',
      costRows: [
        { cropId: 'wheat', perAcreRs: { seed: 1, fertiliser: 1 } },
        { cropId: 'wheat', stateId: 'up', perAcreRs: { seed: 2000, fertiliser: 4000, irrigation: 1500 } },
      ],
    })!;
    expect(p.investment.items).toEqual([
      { item: 'seed', rs: 5000, source: 'farmer' },
      { item: 'fertiliser', rs: 8000, source: 'state_avg' },
      { item: 'labour', rs: 12000, source: 'farmer' },
      { item: 'irrigation', rs: 3000, source: 'state_avg' },
    ]);
    expect(p.investment.totalRs).toBe(28000);
    expect(p.confidence).toBe('high');
  });

  it('perishable crop: never a "hold" suggestion, even when later months are higher', () => {
    const p = cropProjection({ ...wheat, plan: { ...wheat.plan, cropId: 'tomato' }, storable: false, maxStorageMonths: 0, forecast: fc('2026-12', [800, 900, 1000, 1500, 2500, 3000]) })!;
    expect(p.bestSell).toBeUndefined();
    expect(p.priceAtHarvest.mid).toBe(1500);
  });

  it('beyond the forecast: same-month history; without it, the MSP; with neither, no projection', () => {
    const far = { ...wheat, forecast: fc('2026-12', [2400, 2450]) };
    expect(cropProjection({ ...far, sameMonthMedianRs: 2200 })!.priceAtHarvest).toEqual({ low: 1936, mid: 2200, high: 2464 });
    const msp = cropProjection({ ...far, mspRsPerQtl: 2425 })!;
    expect(msp.priceAtHarvest.mid).toBe(2425);
    expect(msp.mspRsPerQtl).toBe(2425);
    expect(cropProjection(far)).toBeNull();
  });

  it('MSP is reported next to a lower market price, and losses go negative', () => {
    const p = cropProjection({ ...wheat, mspRsPerQtl: 2425, forecast: fc('2026-12', [700, 700, 700, 700, 700, 700]) })!;
    expect(p.mspRsPerQtl).toBe(2425);
    expect(p.priceAtHarvest.mid).toBeLessThan(p.mspRsPerQtl!);
    expect(p.profitRs.low).toBeLessThan(0);
    expect(schema.parse(p)).toBeTruthy();
  });
});

describe('A24 logged costs flow into My actual costs', () => {
  it('adds action costs per item; a typed item wins; other logs and deleted ones are ignored', async () => {
    const { costsWithLogs } = await import('../src/projection');
    const logs = [
      { kind: 'action', chip: 'fertiliser', costRs: 1400 },
      { kind: 'action', chip: 'fertiliser', costRs: 600 },
      { kind: 'action', chip: 'spray', costRs: 850 },
      { kind: 'action', costRs: 300 },
      { kind: 'action', chip: 'weeding', costRs: 900, deletedAt: '2026-12-19' },
      { kind: 'harvest', costRs: 5000 },
      { kind: 'action', chip: 'sowing', costRs: 0 },
    ];
    expect(costsWithLogs(undefined, logs)).toEqual({ fertiliser: 2000, plant_protection: 850, other: 300 });
    expect(costsWithLogs({ fertiliser: 2500, labour: 4000 }, logs)).toEqual({ fertiliser: 2500, plant_protection: 850, other: 300, labour: 4000 });
    expect(costsWithLogs(undefined, [])).toBeUndefined();
  });
});
