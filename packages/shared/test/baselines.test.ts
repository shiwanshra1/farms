import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BASELINE_REASONS,
  priceBaseline,
  rankOptions,
  riskBaseline,
  suitabilityBaseline,
  yieldBaseline,
  type CellFeatures,
  type ProfitInput,
  type SeasonOutlook,
} from '../src/ml';
import type {
  Crop,
  CropRegionVariant,
  RiskCalendarEntry,
  SoilType,
  WaterSource,
} from '../src/content';

// Real content (PLACEHOLDER values): the fixtures test the rules, not the numbers.
const load = <T>(f: string): T =>
  JSON.parse(readFileSync(new URL(`../../content/data/${f}`, import.meta.url), 'utf8')) as T;
const crops = new Map(load<Crop[]>('crops.json').map((c) => [c.id, c]));
const variants = load<CropRegionVariant[]>('variants.json');
const calendar = load<RiskCalendarEntry[]>('riskCalendar.json');
const medians = load<{ medianRsPerQtlByCrop: Record<string, number> }>(
  'mandiPlaceholders.json',
).medianRsPerQtlByCrop;

/** Cell features like ml/pipelines builds them (Ballia / Karnal / Nagpur values from M1, rounded). */
const cell = (over: Partial<CellFeatures>): CellFeatures => ({
  cell: '873c10471ffffff',
  districtLgd: '126',
  soil: {},
  dataVersion: 'test',
  ...over,
});
const BALLIA = cell({
  soil: { texture: 'clay_loam', ph: 7.3 },
  rainMmByMonth: [12, 10, 8, 6, 20, 120, 290, 280, 190, 50, 6, 5],
  tMaxCByMonth: [23, 27, 33, 38, 39, 36, 33, 32, 32, 31, 28, 24],
  tMinCByMonth: [9, 12, 17, 22, 26, 27, 26, 26, 25, 21, 15, 10],
});
const KARNAL = cell({
  districtLgd: '67',
  soil: { texture: 'loam', ph: 8.2 },
  rainMmByMonth: [25, 30, 25, 12, 20, 70, 220, 230, 110, 15, 5, 12],
  tMaxCByMonth: [19, 23, 29, 36, 40, 39, 34, 33, 33, 32, 27, 21],
  tMinCByMonth: [6, 9, 14, 19, 24, 27, 27, 26, 24, 18, 11, 7],
});
const NAGPUR = cell({
  districtLgd: '484',
  soil: { texture: 'clay', ph: 7.6 },
  rainMmByMonth: [10, 10, 15, 10, 15, 160, 310, 290, 180, 60, 15, 10],
  tMaxCByMonth: [29, 32, 36, 40, 43, 37, 31, 30, 31, 32, 30, 28],
  tMinCByMonth: [13, 15, 19, 24, 28, 27, 24, 24, 23, 20, 16, 13],
});

interface Fixture {
  region: string;
  district: string;
  season: 'kharif' | 'rabi' | 'zaid';
  sow: string;
  plot: { soilType: SoilType; waterSources: WaterSource[]; floodProne?: boolean };
  cell?: CellFeatures;
  outlook?: SeasonOutlook;
  history?: Record<string, number[]>;
  lastCrop?: string;
}

function run(f: Fixture) {
  const options: ProfitInput[] = variants
    .filter((v) => v.agroRegionId === f.region && v.season === f.season && crops.has(v.cropId))
    .map((variant) => {
      const crop = crops.get(variant.cropId)!;
      const suit = suitabilityBaseline({
        crop,
        variant,
        plot: f.plot,
        targetSowDate: f.sow,
        cell: f.cell,
      });
      const irrigated = !f.plot.waterSources.every((s) => s === 'rainfed');
      const hist = f.history?.[crop.id]?.map((y, i) => ({ year: 2014 - i, yieldTHa: y }));
      const yld = yieldBaseline({
        variant,
        suitability: suit.value,
        districtHistory: hist,
        outlook: f.outlook,
        irrigated,
      });
      const price = priceBaseline({ harvestMonth: '2027-03', medianRsPerQtl: medians[crop.id] });
      const risk = riskBaseline({
        crop,
        variant,
        targetSowDate: f.sow,
        calendar: calendar.filter((c) => c.districtId === f.district),
        floodProne: f.plot.floodProne,
        outlook: f.outlook,
      });
      return {
        variantId: variant.id,
        cropId: crop.id,
        suitability: suit,
        yieldQtlPerAcre: yld,
        priceRsPerQtl: price,
        risk,
        costPerAcreRs: variant.costPerAcreRs,
        areaAcres: 2,
        repeatsLastSeason: f.lastCrop === crop.id,
        durationDays: variant.durationDays,
      };
    });
  return { options, ranked: rankOptions(options) };
}

const NEUTRAL: SeasonOutlook = { enso: 'neutral', iod: 'neutral', asOf: '2026-12-01' };
const EL_NINO: SeasonOutlook = {
  enso: 'el_nino',
  ensoStrength: 'strong',
  iod: 'neutral',
  asOf: '2026-12-01',
};

describe('M2 baselines', () => {
  it('every prediction has a range, reasons from the known list and a model version', () => {
    const { options, ranked } = run({
      region: 'middle-gangetic-up',
      district: 'up-ballia',
      season: 'kharif',
      sow: '2027-06-25',
      plot: { soilType: 'alluvial', waterSources: ['canal'] },
      cell: BALLIA,
    });
    expect(options.length).toBeGreaterThan(1);
    const known = new Set<string>(BASELINE_REASONS);
    for (const o of options) {
      for (const p of [o.suitability, o.yieldQtlPerAcre, o.priceRsPerQtl, o.risk]) {
        expect(p.range!.p10).toBeLessThanOrEqual(p.range!.p50);
        expect(p.range!.p50).toBeLessThanOrEqual(p.range!.p90);
        expect(p.reasons.length).toBeGreaterThan(0);
        for (const r of p.reasons) expect(known.has(r)).toBe(true);
        expect(p.modelVersion).toMatch(/-base@1/);
      }
    }
    for (const r of ranked) {
      expect(r.profit.p10).toBeLessThanOrEqual(r.profit.p90);
      expect(Object.values(r.modelVersions).every(Boolean)).toBe(true);
      for (const k of r.reasons) expect(known.has(k)).toBe(true);
    }
  });

  it('flood-prone kharif plot (Ballia): flood-tolerant crops rank first; intolerant ones lose suitability and carry flood risk', () => {
    const f: Fixture = {
      region: 'middle-gangetic-up',
      district: 'up-ballia',
      season: 'kharif',
      sow: '2027-06-25',
      plot: { soilType: 'alluvial', waterSources: ['canal'], floodProne: true },
      cell: BALLIA,
    };
    const { options, ranked } = run(f);
    expect(crops.get(ranked[0]!.cropId)!.floodTolerance).not.toBe('low');
    for (const o of options) {
      const tol = crops.get(o.cropId)!.floodTolerance;
      if (tol === 'low') {
        expect(o.suitability.reasons).toContain('flood_prone_bad');
        expect(o.risk.byThreat.flood).toBeGreaterThan(0.5);
      }
    }
    expect(ranked.map((r) => r.variantId)).toEqual(run(f).ranked.map((r) => r.variantId)); // stable
    expect(ranked.map((r) => r.variantId)).toMatchInlineSnapshot(`
      [
        "paddy-up-east-kharif",
        "arhar-up-east-kharif",
        "maize-up-east-kharif",
      ]
    `);
  });

  it('rainfed plot (Nagpur, kharif): thirsty crops are marked short of rain; El Niño raises dry-spell risk and trims yield', () => {
    const f: Fixture = {
      region: 'vidarbha-mh',
      district: 'mh-nagpur',
      season: 'kharif',
      sow: '2027-06-20',
      plot: { soilType: 'black', waterSources: ['rainfed'] },
      cell: NAGPUR,
    };
    const neutral = run({ ...f, outlook: NEUTRAL });
    const nino = run({ ...f, outlook: EL_NINO });
    for (const o of neutral.options) {
      const need = crops.get(o.cropId)!.waterNeed;
      if (need === 'low') expect(o.suitability.reasons).toContain('water_ok');
      else
        expect(o.suitability.reasons.some((r) => r === 'rain_enough' || r === 'rain_short')).toBe(
          true,
        );
    }
    for (const [i, o] of nino.options.entries()) {
      const n = neutral.options[i]!;
      expect(o.yieldQtlPerAcre.value).toBeLessThan(n.yieldQtlPerAcre.value);
      // El Niño: drier monsoon, so more dry-spell risk and less heavy-rain risk.
      if (n.risk.byThreat.dry_spell)
        expect(o.risk.byThreat.dry_spell).toBeGreaterThan(n.risk.byThreat.dry_spell);
      if (n.risk.byThreat.heavy_rain)
        expect(o.risk.byThreat.heavy_rain).toBeLessThan(n.risk.byThreat.heavy_rain);
      expect(o.risk.reasons).toContain('outlook_el_nino');
    }
    expect(nino.ranked.map((r) => r.variantId)).toMatchInlineSnapshot(`
      [
        "orange-mh-vidarbha-kharif",
        "tomato-mh-vidarbha-kharif",
        "groundnut-mh-vidarbha-kharif",
        "jowar-mh-vidarbha-kharif",
        "arhar-mh-vidarbha-kharif",
        "soybean-mh-vidarbha-kharif",
        "maize-mh-vidarbha-kharif",
        "cotton-mh-vidarbha-kharif",
      ]
    `);
  });

  it('rabi wheat region (Karnal): a higher rank means more risk-adjusted profit or a better fit; wheat yield comes from history', () => {
    const f: Fixture = {
      region: 'trans-gangetic-hr',
      district: 'hr-karnal',
      season: 'rabi',
      sow: '2026-11-05',
      plot: { soilType: 'loamy', waterSources: ['tubewell'] },
      cell: KARNAL,
      history: { wheat: [4.9, 5.1, 4.6, 5.0, 4.8, 4.2], mustard: [1.7, 1.9, 1.6] },
    };
    const { options, ranked } = run(f);
    // A crop ranked higher earns more after risk, or fits the land better.
    for (let i = 0; i < ranked.length; i++)
      for (let j = i + 1; j < ranked.length; j++)
        expect(
          ranked[i]!.riskAdjustedProfit >= ranked[j]!.riskAdjustedProfit ||
            ranked[i]!.suitability > ranked[j]!.suitability,
        ).toBe(true);
    const wheat = options.find((o) => o.cropId === 'wheat')!;
    expect(wheat.yieldQtlPerAcre.reasons).toContain('yield_district_history');
    // 5-year median 4.9 t/ha ≈ 19.8 qtl/acre before the suitability factor.
    expect(wheat.yieldQtlPerAcre.value).toBeGreaterThan(15);
    expect(wheat.yieldQtlPerAcre.value).toBeLessThanOrEqual(19.9);
    // Repeating wheat costs the rotation bonus.
    const again = run({ ...f, lastCrop: 'wheat' }).ranked.find((r) => r.cropId === 'wheat')!;
    expect(again.score).toBeLessThan(ranked.find((r) => r.cropId === 'wheat')!.score);
    expect(again.reasons).toContain('rotation');
    expect(ranked.map((r) => r.variantId)).toMatchInlineSnapshot(`
      [
        "tomato-hr-rabi",
        "potato-hr-rabi",
        "wheat-hr-rabi",
        "mustard-hr-rabi",
      ]
    `);
  });

  it('Northeast hills, no cell data and unknown soil: still ranks, with lower confidence and soil_unknown', () => {
    const { options, ranked } = run({
      region: 'northeast-hills',
      district: 'none',
      season: 'kharif',
      sow: '2027-04-20',
      plot: { soilType: 'unknown', waterSources: ['rainfed'] },
    });
    expect(ranked.map((r) => r.cropId)).toEqual(expect.arrayContaining(['pineapple', 'ginger']));
    for (const o of options) {
      expect(o.suitability.reasons).toContain('soil_unknown');
      expect(o.suitability.confidence).toBeLessThanOrEqual(0.4);
      expect(o.risk.reasons).toEqual(['risk_low']);
    }
    expect(ranked.map((r) => r.variantId)).toMatchInlineSnapshot(`
      [
        "ginger-ne-kharif",
        "pineapple-ne-kharif",
        "tea-ne-kharif",
        "maize-ne-kharif",
        "paddy-ne-kharif",
      ]
    `);
  });

  it('price wraps the seasonal forecast for the harvest month, else the median ± 20%', () => {
    const forecast = {
      method: 'seasonal-naive-trend@1',
      granularity: 'month' as const,
      basis: 'district' as const,
      commodity: 'wheat',
      districtLgd: '67',
      asOf: '2026-12-01',
      lastPrice: 2400,
      points: [{ period: '2027-04', mid: 2500, p10: 2300, p90: 2700 }],
      bestPeriod: '2027-04',
      yearsUsed: 4,
    };
    const a = priceBaseline({ harvestMonth: '2027-04', forecast, medianRsPerQtl: 2425 });
    expect(a).toMatchObject({
      value: 2500,
      range: { p10: 2300, p50: 2500, p90: 2700 },
      reasons: ['price_forecast'],
      modelVersion: 'price-base@1+seasonal-naive-trend@1',
    });
    const b = priceBaseline({ harvestMonth: '2027-05', forecast, medianRsPerQtl: 2425 });
    expect(b).toMatchObject({
      value: 2425,
      range: { p10: 1940, p50: 2425, p90: 2910 },
      reasons: ['price_median'],
    });
    expect(priceBaseline({ harvestMonth: '2027-05' }).reasons).toEqual(['price_missing']);
  });

  it('ranks 20 crop options in under 5 ms (Worker CPU budget)', () => {
    const f: Fixture = {
      region: 'vidarbha-mh',
      district: 'mh-nagpur',
      season: 'kharif',
      sow: '2027-06-20',
      plot: { soilType: 'black', waterSources: ['borewell'] },
      cell: NAGPUR,
      outlook: EL_NINO,
    };
    const base = variants.filter((v) => crops.has(v.cropId)).slice(0, 20);
    expect(base.length).toBe(20);
    const once = () => {
      const opts: ProfitInput[] = base.map((variant) => {
        const crop = crops.get(variant.cropId)!;
        const suit = suitabilityBaseline({
          crop,
          variant,
          plot: f.plot,
          targetSowDate: f.sow,
          cell: f.cell,
        });
        const risk = riskBaseline({
          crop,
          variant,
          targetSowDate: f.sow,
          calendar,
          outlook: f.outlook,
        });
        return {
          variantId: variant.id,
          cropId: crop.id,
          suitability: suit,
          yieldQtlPerAcre: yieldBaseline({
            variant,
            suitability: suit.value,
            irrigated: true,
            outlook: f.outlook,
          }),
          priceRsPerQtl: priceBaseline({
            harvestMonth: '2027-10',
            medianRsPerQtl: medians[crop.id],
          }),
          risk,
          costPerAcreRs: variant.costPerAcreRs,
          areaAcres: 1,
          durationDays: variant.durationDays,
        };
      });
      return rankOptions(opts);
    };
    for (let i = 0; i < 20; i++) once(); // warm up
    const runs = 200;
    const t = performance.now();
    for (let i = 0; i < runs; i++) once();
    const ms = (performance.now() - t) / runs;
    expect(ms).toBeLessThan(5);
  });
});
