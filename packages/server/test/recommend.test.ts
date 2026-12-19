import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as data from '@anvaddya/content';
import {
  FARMER_REASONS,
  crop,
  cropRegionVariant,
  rankedCrop,
  riskCalendarEntry,
  type Crop,
  type CropRegionVariant,
} from '@anvaddya/shared';
import {
  ENGINE,
  ENGINE_VERSION,
  dayOfYear,
  inSowingWindow,
  overlapsWindow,
  recommend,
  type EngineInput,
} from '../src/recommend';

// ---------- fixtures: test crops, not real agronomy ----------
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
const base = (over: Partial<EngineInput> = {}): EngineInput => ({
  plot: {
    agroRegionId: 'region-a',
    districtId: 'd1',
    soilType: 'alluvial',
    waterSources: ['tubewell'],
  },
  targetSowDate: '2027-06-10',
  history: [],
  content: { crops: [], variants: [], riskCalendar: [], medianRsPerQtl: {} },
  ...over,
});

describe('B5 recommendation engine', () => {
  it('a flood-prone kharif plot avoids long crops in the flood window', () => {
    const crops = [
      mkCrop('longpaddy', { floodTolerance: 'low' }),
      mkCrop('shortmoong', { floodTolerance: 'low' }),
      mkCrop('maize'),
    ];
    const variants = [
      mkVariant('longpaddy', { durationDays: 140 }), // 10 Jun → late Oct: through the flood window
      mkVariant('shortmoong', { durationDays: 45 }), // 10 Jun → 25 Jul: harvested before it
      mkVariant('maize', { durationDays: 100 }),
    ];
    const out = recommend(
      base({
        plot: {
          agroRegionId: 'region-a',
          districtId: 'd1',
          soilType: 'alluvial',
          waterSources: ['canal'],
          floodProne: true,
        },
        content: {
          crops,
          variants,
          riskCalendar: [
            {
              districtId: 'd1',
              threat: 'flood',
              window: { from: '08-01', to: '09-30' },
              annualProbability: 0.3,
              source: 'public_data',
            },
          ],
          medianRsPerQtl: { longpaddy: 3000, shortmoong: 2000, maize: 2000 },
        },
      }),
    );
    const byId = Object.fromEntries(out.ranked.map((r) => [r.cropId, r]));
    expect(byId.longpaddy).toMatchObject({
      verdict: 'avoid',
      reasons: expect.arrayContaining(['risk_flood']),
    });
    expect(out.mix.map((m) => m.variantId)).not.toContain('longpaddy-v');
    expect(byId.shortmoong!.verdict).not.toBe('avoid');
    expect(byId.shortmoong!.riskPct).toBe(0);
    // Maize tolerates some flooding: kept, but the flood-prone plot raises its risk to 0.8 × (1 − 0.5).
    expect(byId.maize).toMatchObject({
      riskPct: 40,
      reasons: expect.arrayContaining(['risk_flood']),
    });
  });

  it('a rainfed plot avoids high-water crops', () => {
    const crops = [
      mkCrop('rice', { waterNeed: 'high' }),
      mkCrop('millet', { waterNeed: 'low' }),
      mkCrop('gram', { waterNeed: 'medium' }),
    ];
    const variants = crops.map((c) => mkVariant(c.id));
    const content = {
      crops,
      variants,
      riskCalendar: [],
      medianRsPerQtl: { rice: 5000, millet: 1000, gram: 1500 },
    };
    const rainfed = recommend(
      base({
        plot: {
          agroRegionId: 'region-a',
          districtId: 'd1',
          soilType: 'alluvial',
          waterSources: ['rainfed'],
        },
        content,
      }),
    );
    const verdict = (o: typeof rainfed, id: string) =>
      o.ranked.find((r) => r.cropId === id)!.verdict;
    expect(verdict(rainfed, 'rice')).toBe('avoid');
    expect(rainfed.ranked.find((r) => r.cropId === 'rice')!.reasons).toContain('water_too_little');
    expect(verdict(rainfed, 'gram')).toBe('avoid');
    expect(verdict(rainfed, 'millet')).toBe('recommended');
    // The same crops on an irrigated plot: rice (best margin) is back.
    const irrigated = recommend(base({ content }));
    expect(verdict(irrigated, 'rice')).toBe('recommended');
  });

  it('output carries the engine version and validates against the shared schema', () => {
    const crops = [mkCrop('a'), mkCrop('b'), mkCrop('c')];
    const out = recommend(
      base({
        content: {
          crops,
          variants: crops.map((c) => mkVariant(c.id)),
          riskCalendar: [],
          medianRsPerQtl: { a: 3000, b: 2500, c: 2000 },
        },
      }),
    );
    expect(out.engineVersion).toBe(ENGINE_VERSION);
    expect(() => z.array(rankedCrop).parse(out.ranked)).not.toThrow();
    expect(out.mix.length).toBeGreaterThanOrEqual(2);
    expect(out.mix.reduce((n, m) => n + m.share, 0)).toBeCloseTo(1, 5);
  });

  it('only offers variants of this region whose sowing window is within ±15 days', () => {
    const crops = [mkCrop('a'), mkCrop('b'), mkCrop('c')];
    const variants = [
      mkVariant('a', { sowingWindow: { from: '06-20', to: '07-10' } }), // starts 10 days after the target: in
      mkVariant('b', { sowingWindow: { from: '07-01', to: '07-31' } }), // 21 days after: out
      mkVariant('c', { agroRegionId: 'region-b' }),
    ];
    const out = recommend(
      base({ content: { crops, variants, riskCalendar: [], medianRsPerQtl: {} } }),
    );
    expect(out.ranked.map((r) => r.cropId)).toEqual(['a']);
  });

  it('risk % = chance × (1 − tolerance), the largest window, rounded to 5', () => {
    const crops = [mkCrop('a', { heatTolerance: 'medium', frostTolerance: 'high' })];
    const out = recommend(
      base({
        targetSowDate: '2027-11-10',
        content: {
          crops,
          variants: [
            mkVariant('a', {
              sowingWindow: { from: '11-01', to: '11-30' },
              durationDays: 150,
              season: 'rabi',
            }),
          ],
          riskCalendar: [
            {
              districtId: 'd1',
              threat: 'frost',
              window: { from: '12-20', to: '01-25' },
              annualProbability: 0.6,
              source: 'public_data',
            },
            {
              districtId: 'd1',
              threat: 'heatwave',
              window: { from: '03-20', to: '05-10' },
              annualProbability: 0.47,
              source: 'public_data',
            },
            {
              districtId: 'd2',
              threat: 'hail',
              window: { from: '01-01', to: '03-01' },
              annualProbability: 0.9,
              source: 'public_data',
            },
          ],
          medianRsPerQtl: { a: 2000 },
        },
      }),
    );
    // frost 0.6 × 0.2 = 12% ; heat 0.47 × 0.5 = 23.5% → 25 (d2's hail is another district).
    expect(out.ranked[0]).toMatchObject({
      riskPct: 25,
      reasons: expect.arrayContaining(['risk_heatwave']),
    });
  });

  it("history: last season's crop and crops that failed score lower", () => {
    const crops = [mkCrop('a'), mkCrop('b')];
    const content = {
      crops,
      variants: crops.map((c) => mkVariant(c.id)),
      riskCalendar: [],
      medianRsPerQtl: { a: 2000, b: 2000 },
    };
    const fresh = recommend(base({ content }));
    expect(fresh.ranked[0]!.score).toBe(fresh.ranked[1]!.score);
    const out = recommend(
      base({
        content,
        history: [{ cropId: 'a', season: 'kharif', year: 2026, problems: ['flood'] }],
      }),
    );
    const a = out.ranked.find((r) => r.cropId === 'a')!;
    expect(a.reasons).toEqual(expect.arrayContaining(['rotation', 'failed_before']));
    expect(a.score).toBeLessThan(out.ranked.find((r) => r.cropId === 'b')!.score);
  });

  it('B16 M-NEXT: after wheat, a pulse then an oilseed move up and a second cereal moves down', () => {
    const crops = [
      mkCrop('wheat', { family: 'cereal' }),
      mkCrop('maize', { family: 'cereal' }),
      mkCrop('moong', { family: 'pulse' }),
      mkCrop('mustard', { family: 'oilseed' }),
    ];
    const reason = { hi: 'x', en: 'x' };
    const rotations = [
      { id: 'cereal-then-pulse', after: { family: 'cereal' }, next: [{ family: 'pulse' }], kind: 'prefer' as const, bonus: 0.3, reason },
      { id: 'cereal-then-oilseed', after: { family: 'cereal' }, next: [{ family: 'oilseed' }], kind: 'prefer' as const, bonus: 0.15, reason },
      { id: 'no-cereal-twice', after: { family: 'cereal' }, next: [{ family: 'cereal' }], kind: 'avoid' as const, bonus: -0.2, reason },
    ];
    const content = {
      crops,
      variants: crops.map((c) => mkVariant(c.id)),
      riskCalendar: [],
      medianRsPerQtl: { wheat: 2000, maize: 2000, moong: 2000, mustard: 2000 },
    };
    const history = [{ cropId: 'wheat', season: 'rabi' as const, year: 2026, problems: [] }];
    const without = recommend(base({ content, history }));
    const out = recommend(base({ content: { ...content, rotations }, history }));
    const score = (o: typeof out, id: string) => o.ranked.find((r) => r.cropId === id)!.score;
    expect(out.ranked[0]!.cropId).toBe('moong');
    expect(out.ranked[1]!.cropId).toBe('mustard');
    expect(score(out, 'moong')).toBe(Math.min(100, score(without, 'moong') + 6));
    expect(score(out, 'maize')).toBeLessThan(score(without, 'maize'));
    expect(out.ranked.find((r) => r.cropId === 'moong')!.reasons).toContain('rotation_good');
    expect(out.ranked.find((r) => r.cropId === 'maize')!.reasons).toContain('rotation_avoid');
  });

  it('dates: windows that wrap the year end, and growing periods into next year', () => {
    expect(dayOfYear('01-01')).toBe(0);
    expect(dayOfYear('12-31')).toBe(364);
    expect(inSowingWindow('2027-01-05', { from: '12-15', to: '01-25' })).toBe(true);
    expect(inSowingWindow('2027-02-15', { from: '12-15', to: '01-25' })).toBe(false);
    expect(overlapsWindow('2027-11-01', 130, { from: '02-15', to: '04-10' })).toBe(true); // harvest ~11 Mar
    expect(overlapsWindow('2027-11-01', 90, { from: '02-15', to: '04-10' })).toBe(false); // harvest ~30 Jan
  });

  it('runs on the C2 placeholder content: a Ballia rainfed kharif plot gets a valid plan', () => {
    const out = recommend({
      plot: {
        agroRegionId: 'middle-gangetic-up',
        districtId: 'up-ballia',
        soilType: 'alluvial',
        waterSources: ['rainfed'],
      },
      targetSowDate: '2027-07-01',
      history: [],
      content: {
        crops: z.array(crop).parse(data.crops),
        variants: z.array(cropRegionVariant).parse(data.variants),
        riskCalendar: z.array(riskCalendarEntry).parse(data.riskCalendar),
        medianRsPerQtl: data.mandiPlaceholders.medianRsPerQtlByCrop as Record<string, number>,
      },
    });
    expect(out.ranked.length).toBeGreaterThan(0);
    expect(() => z.array(rankedCrop).parse(out.ranked)).not.toThrow();
    for (const r of out.ranked) if (r.verdict !== 'avoid') expect(r.reasons).toContain('water_ok');
  });

  it('engine settings stay in range (weights now live in the shared BASELINE)', () => {
    expect(ENGINE.failurePenalty).toBeGreaterThan(0);
    expect(ENGINE.failurePenalty).toBeLessThan(1);
  });
});

describe('B15 engine 2.0 (ML interfaces)', () => {
  const crops = [
    mkCrop('paddy', { waterNeed: 'high', floodTolerance: 'high' }),
    mkCrop('maize', { waterNeed: 'medium' }),
    mkCrop('arhar', { waterNeed: 'low' }),
  ];
  const content = {
    crops,
    variants: crops.map((c) => mkVariant(c.id)),
    riskCalendar: [],
    medianRsPerQtl: { paddy: 2300, maize: 2000, arhar: 7000 },
  };
  const cell = {
    cell: '873c10471ffffff',
    districtLgd: '126',
    soil: { texture: 'clay_loam' as const },
    rainMmByMonth: [5, 5, 5, 5, 10, 40, 60, 60, 40, 10, 5, 5],
    dataVersion: 't',
  };

  it('stores model versions, an empty quick list, and only reasons the app can show', () => {
    const out = recommend(base({ content }));
    expect(out.engineVersion).toBe('rec-2.0.0');
    expect(out.modelVersions).toMatchObject({
      suitability: 'suit-base@1',
      yield: 'yield-base@1',
      price: 'price-base@1',
      risk: 'risk-base@1',
      profit: 'profit-base@1',
    });
    expect(out.quick).toEqual([]);
    expect(out.alternatives).toEqual([]);
    const known = new Set<string>(FARMER_REASONS);
    for (const r of out.ranked) {
      expect(r.reasons.length).toBeLessThanOrEqual(6);
      for (const k of r.reasons) expect(known.has(k)).toBe(true);
    }
    expect(recommend(base({ content }))).toEqual(out); // deterministic
  });

  it('alternatives: up to 3 other crops with more risk-adjusted profit than the named one', () => {
    const out = recommend(base({ content, named: 'maize' }));
    expect(out.alternatives.length).toBeGreaterThan(0);
    expect(out.alternatives.length).toBeLessThanOrEqual(3);
    expect(out.alternatives.map((a) => a.cropId)).not.toContain('maize');
    expect(out.alternatives.map((a) => a.cropId)).toContain('arhar'); // 7000/qtl vs 2000
    expect(() => z.array(rankedCrop).max(3).parse(out.alternatives)).not.toThrow();
    expect(recommend(base({ content, named: 'unknown-crop' })).alternatives).toEqual([]);
  });

  it('D1 inputs: cell rain decides thirsty crops on rainfed plots; district history sets the yield', () => {
    const rainfed = {
      agroRegionId: 'region-a',
      districtId: 'd1',
      soilType: 'alluvial' as const,
      waterSources: ['rainfed' as const],
    };
    const without = recommend(base({ content, plot: rainfed }));
    const dry = recommend(base({ content, plot: rainfed, cell }));
    const maize = (o: typeof dry) => o.ranked.find((r) => r.cropId === 'maize')!;
    expect(maize(without)).toMatchObject({
      verdict: 'avoid',
      reasons: expect.arrayContaining(['water_too_little']),
    });
    expect(maize(dry)).toMatchObject({
      verdict: 'avoid',
      reasons: expect.arrayContaining(['rain_short']),
    });
    // Enough monsoon rain: a rainfed plot can grow it after all.
    const wet = recommend(
      base({
        content,
        plot: rainfed,
        cell: { ...cell, rainMmByMonth: [5, 5, 5, 5, 10, 150, 300, 280, 180, 40, 5, 5] },
      }),
    );
    expect(maize(wet).verdict).not.toBe('avoid');
    expect(maize(wet).reasons).toContain('rain_enough');
    const hist = [2010, 2011, 2012, 2013, 2014].map((year) => ({
      cropId: 'maize',
      season: 'kharif',
      year,
      yieldTHa: 5,
    }));
    const withHist = recommend(base({ content, districtYields: hist }));
    // 5 t/ha ≈ 20.2 qtl/acre × suitability factor, instead of the content's 10 qtl/acre.
    expect(maize(withHist).returnPerAcre).toBeGreaterThan(
      maize(recommend(base({ content }))).returnPerAcre,
    );
    // Rabi history does not count for a kharif variant.
    const rabi = hist.map((h) => ({ ...h, season: 'rabi' }));
    expect(maize(recommend(base({ content, districtYields: rabi })))).toEqual(
      maize(recommend(base({ content }))),
    );
  });

  it('a weak-monsoon outlook lowers rainfed kharif returns and says so', () => {
    const rainfed = {
      agroRegionId: 'region-a',
      districtId: 'd1',
      soilType: 'alluvial' as const,
      waterSources: ['rainfed' as const],
    };
    const calendar = [
      {
        districtId: 'd1',
        threat: 'dry_spell' as const,
        window: { from: '07-01', to: '08-15' },
        annualProbability: 0.3,
        source: 'public_data' as const,
      },
    ];
    const c2 = { ...content, riskCalendar: calendar };
    const neutral = recommend(
      base({
        content: c2,
        plot: rainfed,
        outlook: { enso: 'neutral', iod: 'neutral', asOf: '2026-12-01' },
      }),
    );
    const nino = recommend(
      base({
        content: c2,
        plot: rainfed,
        outlook: { enso: 'el_nino', ensoStrength: 'strong', iod: 'neutral', asOf: '2026-12-01' },
      }),
    );
    const arhar = (o: typeof nino) => o.ranked.find((r) => r.cropId === 'arhar')!;
    expect(arhar(nino).returnPerAcre).toBeLessThan(arhar(neutral).returnPerAcre);
    expect(arhar(nino).reasons).toContain('outlook_el_nino');
  });

  it('A22: alternatives always earn more after risk than the named crop', () => {
    for (const named of ['maize', 'paddy', 'arhar']) {
      const out = recommend(base({ content, named }));
      const own = Math.max(
        ...out.ranked.filter((r) => r.cropId === named).map((r) => r.riskAdjustedProfit!),
      );
      for (const a of out.alternatives) expect(a.riskAdjustedProfit!).toBeGreaterThan(own);
    }
  });

  it('A22: quick crops are the kept short-cycle ones, with the days they take', () => {
    const c2 = {
      ...content,
      crops: [...crops, mkCrop('moong', { waterNeed: 'low', shortCycle: true })],
      variants: [...content.variants, mkVariant('moong', { durationDays: 65 })],
      medianRsPerQtl: { ...content.medianRsPerQtl, moong: 7000 },
    };
    const out = recommend(base({ content: c2 }));
    expect(out.quick.map((q) => q.cropId)).toEqual(['moong']);
    expect(out.quick[0]).toMatchObject({ fitsFrom: '2027-06-10', fitsTo: '2027-08-14' });
    expect(recommend(base({ content })).combos).toEqual([]); // no compatibility content → no combos
  });

  it('A22: combos come from M-COMBO, never put an avoid pair together, and fit the stored shape', async () => {
    const { combo } = await import('@anvaddya/shared');
    const reason = { en: 'x', hi: 'x' };
    const c3 = {
      ...content,
      crops: [...crops, mkCrop('moong', { waterNeed: 'low', family: 'pulse' })],
      variants: [...content.variants, mkVariant('moong', { durationDays: 65 })],
      medianRsPerQtl: { ...content.medianRsPerQtl, moong: 7000 },
      compatibility: [
        { a: 'paddy', b: 'arhar', relation: 'avoid' as const, reason },
        { a: 'maize', b: 'moong', relation: 'companion' as const, reason },
      ],
    };
    const out = recommend(base({ content: c3, plot: { ...base().plot, areaAcres: 2 } }));
    expect(out.combos.length).toBeGreaterThanOrEqual(3);
    for (const c of out.combos) {
      expect(() => combo.parse(c)).not.toThrow();
      const ids = c.items.map((i) => i.variantId);
      expect(ids.includes('paddy-v') && ids.includes('arhar-v')).toBe(false);
      expect(c.items.reduce((a, i) => a + i.share, 0)).toBeCloseTo(1, 6);
      expect(c.totals.profitRs.low).toBeLessThanOrEqual(c.totals.profitRs.high);
    }
  });
});
