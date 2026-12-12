import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as data from '@anvaddya/content';
import { crop, cropRegionVariant, rankedCrop, riskCalendarEntry, type Crop, type CropRegionVariant } from '@anvaddya/shared';
import { ENGINE, ENGINE_VERSION, dayOfYear, inSowingWindow, overlapsWindow, recommend, type EngineInput } from '../src/recommend';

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
  plot: { agroRegionId: 'region-a', districtId: 'd1', soilType: 'alluvial', waterSources: ['tubewell'] },
  targetSowDate: '2027-06-10',
  history: [],
  content: { crops: [], variants: [], riskCalendar: [], medianRsPerQtl: {} },
  ...over,
});

describe('B5 recommendation engine', () => {
  it('a flood-prone kharif plot avoids long crops in the flood window', () => {
    const crops = [mkCrop('longpaddy', { floodTolerance: 'low' }), mkCrop('shortmoong', { floodTolerance: 'low' }), mkCrop('maize')];
    const variants = [
      mkVariant('longpaddy', { durationDays: 140 }), // 10 Jun → late Oct: through the flood window
      mkVariant('shortmoong', { durationDays: 45 }), // 10 Jun → 25 Jul: harvested before it
      mkVariant('maize', { durationDays: 100 }),
    ];
    const out = recommend(
      base({
        plot: { agroRegionId: 'region-a', districtId: 'd1', soilType: 'alluvial', waterSources: ['canal'], floodProne: true },
        content: {
          crops,
          variants,
          riskCalendar: [{ districtId: 'd1', threat: 'flood', window: { from: '08-01', to: '09-30' }, annualProbability: 0.3, source: 'public_data' }],
          medianRsPerQtl: { longpaddy: 3000, shortmoong: 2000, maize: 2000 },
        },
      }),
    );
    const byId = Object.fromEntries(out.ranked.map((r) => [r.cropId, r]));
    expect(byId.longpaddy).toMatchObject({ verdict: 'avoid', reasons: expect.arrayContaining(['risk_flood']) });
    expect(out.mix.map((m) => m.variantId)).not.toContain('longpaddy-v');
    expect(byId.shortmoong!.verdict).not.toBe('avoid');
    expect(byId.shortmoong!.riskPct).toBe(0);
    // Maize tolerates some flooding: kept, but the flood-prone plot raises its risk to 0.8 × (1 − 0.5).
    expect(byId.maize).toMatchObject({ riskPct: 40, reasons: expect.arrayContaining(['risk_flood']) });
  });

  it('a rainfed plot avoids high-water crops', () => {
    const crops = [mkCrop('rice', { waterNeed: 'high' }), mkCrop('millet', { waterNeed: 'low' }), mkCrop('gram', { waterNeed: 'medium' })];
    const variants = crops.map((c) => mkVariant(c.id));
    const content = { crops, variants, riskCalendar: [], medianRsPerQtl: { rice: 5000, millet: 1000, gram: 1500 } };
    const rainfed = recommend(base({ plot: { agroRegionId: 'region-a', districtId: 'd1', soilType: 'alluvial', waterSources: ['rainfed'] }, content }));
    const verdict = (o: typeof rainfed, id: string) => o.ranked.find((r) => r.cropId === id)!.verdict;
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
    const out = recommend(base({ content: { crops, variants: crops.map((c) => mkVariant(c.id)), riskCalendar: [], medianRsPerQtl: { a: 3000, b: 2500, c: 2000 } } }));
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
    const out = recommend(base({ content: { crops, variants, riskCalendar: [], medianRsPerQtl: {} } }));
    expect(out.ranked.map((r) => r.cropId)).toEqual(['a']);
  });

  it('risk % = chance × (1 − tolerance), the largest window, rounded to 5', () => {
    const crops = [mkCrop('a', { heatTolerance: 'medium', frostTolerance: 'high' })];
    const out = recommend(
      base({
        targetSowDate: '2027-11-10',
        content: {
          crops,
          variants: [mkVariant('a', { sowingWindow: { from: '11-01', to: '11-30' }, durationDays: 150, season: 'rabi' })],
          riskCalendar: [
            { districtId: 'd1', threat: 'frost', window: { from: '12-20', to: '01-25' }, annualProbability: 0.6, source: 'public_data' },
            { districtId: 'd1', threat: 'heatwave', window: { from: '03-20', to: '05-10' }, annualProbability: 0.47, source: 'public_data' },
            { districtId: 'd2', threat: 'hail', window: { from: '01-01', to: '03-01' }, annualProbability: 0.9, source: 'public_data' },
          ],
          medianRsPerQtl: { a: 2000 },
        },
      }),
    );
    // frost 0.6 × 0.2 = 12% ; heat 0.47 × 0.5 = 23.5% → 25 (d2's hail is another district).
    expect(out.ranked[0]).toMatchObject({ riskPct: 25, reasons: expect.arrayContaining(['risk_heatwave']) });
  });

  it("history: last season's crop and crops that failed score lower", () => {
    const crops = [mkCrop('a'), mkCrop('b')];
    const content = { crops, variants: crops.map((c) => mkVariant(c.id)), riskCalendar: [], medianRsPerQtl: { a: 2000, b: 2000 } };
    const fresh = recommend(base({ content }));
    expect(fresh.ranked[0]!.score).toBe(fresh.ranked[1]!.score);
    const out = recommend(base({ content, history: [{ cropId: 'a', season: 'kharif', year: 2026, problems: ['flood'] }] }));
    const a = out.ranked.find((r) => r.cropId === 'a')!;
    expect(a.reasons).toEqual(expect.arrayContaining(['rotation', 'failed_before']));
    expect(a.score).toBeLessThan(out.ranked.find((r) => r.cropId === 'b')!.score);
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
      plot: { agroRegionId: 'middle-gangetic-up', districtId: 'up-ballia', soilType: 'alluvial', waterSources: ['rainfed'] },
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

  it('every weight is marked for the founder and sums to 1', () => {
    const w = ENGINE.weights;
    expect(w.soil + w.water + w.risk + w.margin + w.history).toBeCloseTo(1, 10);
  });
});
