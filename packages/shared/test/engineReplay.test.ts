import { describe, expect, it } from 'vitest';
import {
  clearModelCache,
  engineInputFromSnapshot,
  engineSnapshot,
  engineSnapshotOf,
  mixTotals,
  recommend,
  recommendation,
  type Crop,
  type CropRegionVariant,
  type EngineInput,
} from '../src';

// Test crops and models, not real agronomy.
const mkCrop = (id: string, over: Partial<Crop> = {}): Crop => ({
  id,
  name: { hi: id, en: id },
  art: id,
  waterNeed: 'medium',
  floodTolerance: 'medium',
  heatTolerance: 'medium',
  frostTolerance: 'medium',
  soils: ['alluvial'],
  ...over,
});
const mkVariant = (cropId: string, over: Partial<CropRegionVariant> = {}): CropRegionVariant => ({
  id: `${cropId}-v`,
  cropId,
  agroRegionId: 'region-a',
  season: 'kharif',
  sowingWindow: { from: '06-01', to: '06-30' },
  varieties: [],
  durationDays: 100,
  costPerAcreRs: 10000,
  typicalYieldQtlPerAcre: 10,
  stages: [],
  careTemplateId: 't',
  ...over,
});
const meta = { trainedAt: '2026-12-19T00:00:00.000Z', dataVersion: 't', metrics: {} };
/** A server-only yield model that splits on the content yield and the cell's rain. */
const yieldModel = {
  kind: 'trees',
  model: 'yield',
  modelVersion: 'yield-test@1',
  ...meta,
  serverOnly: true,
  features: ['content_yield_qtl_acre', 'season_rain_mm'],
  baseScore: 0,
  outputs: {
    p10: [[{ f: 0, t: 12, l: 1, r: 2 }, { v: 7.25 }, { v: 13.5 }]],
    p50: [
      [
        { f: 0, t: 12, l: 1, r: 2 },
        { f: 1, t: 700, l: 3, r: 4 },
        { v: 17.125 },
        { v: 8.5 },
        { v: 10.75 },
      ],
    ],
    p90: [[{ f: 0, t: 12, l: 1, r: 2 }, { v: 12.5 }, { v: 21 }]],
  },
};
const suitModel = {
  kind: 'trees',
  model: 'suitability',
  modelVersion: 'suit-test@1',
  ...meta,
  features: ['soil_ph'],
  baseScore: 0,
  transform: 'sigmoid',
  outputs: { p: [[{ f: 0, t: 7.2, l: 1, r: 2 }, { v: 1.3 }, { v: -0.4 }]] },
};

const input = (over: Partial<EngineInput> = {}): EngineInput => ({
  plot: {
    agroRegionId: 'region-a',
    districtId: 'd1',
    soilType: 'alluvial',
    waterSources: ['tubewell'],
    areaAcres: 2.5,
  },
  targetSowDate: '2027-06-10',
  history: [{ cropId: 'maize', season: 'kharif', year: 2026, problems: [] }],
  content: {
    crops: [
      mkCrop('paddy', { waterNeed: 'high' }),
      mkCrop('maize'),
      mkCrop('moong', { heatTolerance: 'low' }),
      mkCrop('cotton'),
    ],
    variants: [
      mkVariant('paddy', { typicalYieldQtlPerAcre: 22, costPerAcreRs: 18000, durationDays: 120 }),
      mkVariant('maize', { typicalYieldQtlPerAcre: 18 }),
      mkVariant('moong', { typicalYieldQtlPerAcre: 4, durationDays: 65, costPerAcreRs: 7000 }),
      mkVariant('cotton', { typicalYieldQtlPerAcre: 9, durationDays: 160, costPerAcreRs: 16000 }),
    ],
    riskCalendar: [
      {
        districtId: 'd1',
        threat: 'heatwave',
        window: { from: '06-15', to: '06-30' },
        annualProbability: 0.3,
        source: 'public_data',
      },
    ],
    medianRsPerQtl: { paddy: 2300, maize: 2100, moong: 7500, cotton: 6800 },
  },
  cell: {
    cell: '873da1fffffffff',
    districtLgd: '190',
    soil: { texture: 'loam', ph: 6.8 },
    rainMmByMonth: [10, 12, 8, 6, 20, 140, 260, 250, 170, 40, 6, 5],
    tMaxCByMonth: [22, 25, 31, 36, 39, 37, 33, 32, 32, 31, 28, 24],
    tMinCByMonth: [8, 11, 16, 21, 25, 27, 26, 25, 24, 19, 13, 9],
    dataVersion: 'm1:test',
  },
  districtYields: [
    { cropId: 'paddy', season: 'kharif', year: 2012, yieldTHa: 3.1 },
    { cropId: 'paddy', season: 'kharif', year: 2013, yieldTHa: 3.4 },
    { cropId: 'wheat', season: 'rabi', year: 2013, yieldTHa: 4.1 },
  ],
  outlook: { enso: 'el_nino', iod: 'neutral', asOf: '2026-12-01' },
  models: { yield: yieldModel, suitability: suitModel },
  ...over,
});

const comparable = (o: ReturnType<typeof recommend>) => ({
  ranked: o.ranked,
  mix: o.mix,
  modelVersions: o.modelVersions,
  alternatives: o.alternatives,
  profitPerAcre: o.profitPerAcre,
});

describe('M7 the same plan on the phone', () => {
  it('replays a plan from its stored snapshot without the model files: same scores, ranks, mix', () => {
    clearModelCache();
    const worker = input();
    const out = recommend(worker);
    expect(out.modelVersions).toMatchObject({ yield: 'yield-test@1', suitability: 'suit-test@1' });
    expect(Object.keys(out.outputs.yield!.byVariant).sort()).toEqual([
      'cotton-v',
      'maize-v',
      'moong-v',
      'paddy-v',
    ]);

    // Stored in Firestore and read back on the phone.
    const stored = engineSnapshot.parse(JSON.parse(JSON.stringify(engineSnapshotOf(worker, out))));
    expect(stored.districtYields!.map((y) => y.cropId)).not.toContain('wheat'); // only candidate crops
    const phone = recommend(engineInputFromSnapshot(stored, worker.content));
    expect(comparable(phone)).toEqual(comparable(out));
    expect(phone.usage.yield).toMatchObject({ modelVersion: 'yield-test@1', baselineUsed: 0 });
  });

  it('a plan made with baselines only replays with baselines', () => {
    const worker = input({ models: {} });
    const out = recommend(worker);
    const snap = engineSnapshotOf(worker, out);
    expect(snap.outputs).toBeUndefined();
    expect(comparable(recommend(engineInputFromSnapshot(snap, worker.content)))).toEqual(
      comparable(out),
    );
  });

  it('the farmer’s own cost re-scores at once: lower profit, investment and maybe a new rank', () => {
    const worker = input();
    const out = recommend(worker);
    const snap = engineSnapshotOf(worker, out);
    const mine = recommend(
      engineInputFromSnapshot(snap, worker.content, { costPerAcreRs: { 'maize-v': 25000 } }),
    );
    const before = out.ranked.find((r) => r.variantId === 'maize-v')!;
    const after = mine.ranked.find((r) => r.variantId === 'maize-v')!;
    expect(after.investmentPerAcre).toBe(25000);
    expect(mine.profitPerAcre['maize-v']!.p50).toBe(out.profitPerAcre['maize-v']!.p50 - 15000);
    expect(after.score).toBeLessThan(before.score);
  });

  it('mix totals follow the area split', () => {
    const out = recommend(input());
    const [a, b] = out.mix;
    const half = mixTotals(out, [
      { variantId: a!.variantId, areaAcres: 1.25 },
      { variantId: b!.variantId, areaAcres: 1.25 },
    ]);
    const ra = out.ranked.find((r) => r.variantId === a!.variantId)!;
    const rb = out.ranked.find((r) => r.variantId === b!.variantId)!;
    expect(half.investmentRs).toBe(
      Math.round(1.25 * ra.investmentPerAcre + 1.25 * rb.investmentPerAcre),
    );
    expect(half.riskPct).toBe(Math.round((ra.riskPct + rb.riskPct) / 2));
    expect(half.profitRs.low).toBeLessThanOrEqual(half.profitRs.likely);
    expect(half.profitRs.likely).toBeLessThanOrEqual(half.profitRs.high);
  });

  it('the snapshot fits in a recommendation doc', () => {
    const worker = input();
    const out = recommend(worker);
    const doc = recommendation.omit({ createdAt: true, updatedAt: true }).safeParse({
      farmerId: 'f1',
      plotId: 'p1',
      targetSowDate: '2027-06-10',
      status: 'draft',
      ranked: out.ranked,
      mix: out.mix,
      engineInputs: engineSnapshotOf(worker, out),
      schemaVersion: 1,
    });
    expect(doc.success).toBe(true);
  });
});
