import { area as turfArea } from '@turf/area';
import { describe, expect, it } from 'vitest';
import {
  COMBO,
  labourClash,
  layoutPlot,
  searchCombos,
  splitArea,
  type ComboCandidate,
} from '../src';
import type { CompatibilityPair } from '../src';

const c = (
  cropId: string,
  profit: number,
  water: ComboCandidate['waterNeed'],
  family: string,
  days: number,
  risk = 20,
): ComboCandidate => ({
  cropId,
  variantId: `${cropId}-v`,
  profitPerAcre: profit,
  riskPct: risk,
  waterNeed: water,
  family,
  durationDays: days,
});
const reason = { en: 'x', hi: 'x' };
const pair = (
  a: string,
  b: string,
  relation: CompatibilityPair['relation'],
): CompatibilityPair => ({ a, b, relation, reason });

const candidates = [
  c('sugarcane', 60000, 'high', 'cash', 330),
  c('maize', 30000, 'medium', 'cereal', 100),
  c('moong', 22000, 'low', 'pulse', 68),
  c('arhar', 28000, 'low', 'pulse', 175),
  c('soybean', 25000, 'medium', 'oilseed', 98),
  c('cotton', 35000, 'medium', 'fibre', 160),
  c('bajra', 15000, 'low', 'millet', 85),
];
const compatibility = [
  pair('maize', 'sugarcane', 'avoid'),
  pair('maize', 'moong', 'companion'),
  pair('arhar', 'soybean', 'companion'),
  pair('cotton', 'arhar', 'avoid'),
];

describe('M4 combo search', () => {
  const out = searchCombos({ candidates, compatibility, plotAcres: 2, waterSource: 'canal' });

  it('returns 3–6 combos of 2–7 crops, best first', () => {
    expect(out.length).toBeGreaterThanOrEqual(3);
    expect(out.length).toBeLessThanOrEqual(6);
    for (const x of out) expect(x.parts.length).toBeGreaterThanOrEqual(2);
    expect(out.map((x) => x.score)).toEqual([...out.map((x) => x.score)].sort((a, b) => b - a));
  });

  it('never pairs an avoid pair', () => {
    for (const x of out) {
      const ids = x.parts.map((p) => p.cropId);
      expect(ids.includes('maize') && ids.includes('sugarcane')).toBe(false);
      expect(ids.includes('cotton') && ids.includes('arhar')).toBe(false);
    }
  });

  it('respects water and the minimum share; shares add up to 1', () => {
    for (const x of out) {
      expect(x.waterUse).toBeLessThanOrEqual(x.waterAvailable + 1e-6);
      for (const p of x.parts) expect(p.share).toBeGreaterThanOrEqual(COMBO.minShare - 1e-3);
      expect(x.parts.reduce((a, p) => a + p.share, 0)).toBeCloseTo(1, 6);
    }
    // Rainfed water cannot carry much sugarcane: thirsty crops are held near the minimum.
    const dry = searchCombos({ candidates, compatibility, plotAcres: 2, waterSource: 'rainfed' });
    for (const x of dry) {
      expect(x.waterUse).toBeLessThanOrEqual(1.5 + 1e-6);
      const cane = x.parts.find((p) => p.cropId === 'sugarcane');
      if (cane) expect(cane.share).toBeLessThan(0.3);
    }
  });

  it('labour: no more than two harvests in the same fortnight', () => {
    expect(labourClash([98, 100, 105])).toBe(true);
    expect(labourClash([68, 100, 175])).toBe(false);
    for (const x of out)
      expect(
        labourClash(
          x.parts.map((p) => candidates.find((k) => k.cropId === p.cropId)!.durationDays),
        ),
      ).toBe(false);
  });

  it('labels by family, totals for the plot, and offers livestock that fits', () => {
    const withStock = searchCombos({
      candidates,
      compatibility,
      plotAcres: 2,
      waterSource: 'rainfed',
      livestock: [
        {
          id: 'goat',
          kind: 'goat',
          name: reason,
          unit: reason,
          spaceSqm: 50,
          waterLitresPerDay: 60,
          setupCostRs: 1,
          runningCostRsPerYear: 1,
          incomeRsPerYear: 1,
          feedFromResidue: ['arhar', 'moong'],
          manureKgPerYear: 1,
          minPlotAcres: 0.5,
          labourHoursPerDay: 1,
        },
        {
          id: 'fish',
          kind: 'fish_pond',
          name: reason,
          unit: reason,
          spaceSqm: 1000,
          waterLitresPerDay: 0,
          setupCostRs: 1,
          runningCostRsPerYear: 1,
          incomeRsPerYear: 1,
          feedFromResidue: [],
          manureKgPerYear: 0,
          minPlotAcres: 1,
          labourHoursPerDay: 1,
        },
      ],
    });
    const x = withStock[0]!;
    expect(x.label.reduce((a, l) => a + l.n, 0)).toBe(x.parts.length);
    expect(x.totalProfit).toBe(Math.round(x.profitPerAcre * 2));
    expect(withStock.flatMap((y) => y.livestock)).not.toContain('fish'); // no pond on rainfed land
    for (const y of withStock)
      expect(y.livestock.includes('goat')).toBe(
        y.parts.some((p) => p.cropId === 'arhar' || p.cropId === 'moong'),
      );
  });

  it('area split puts the rest where it earns most within water', () => {
    expect(
      splitArea(
        [
          { profit: 10, water: 1 },
          { profit: 20, water: 3 },
        ],
        3,
      ),
    ).toEqual([0.1, 0.9]);
    const s = splitArea(
      [
        { profit: 10, water: 1 },
        { profit: 20, water: 3 },
      ],
      2,
    )!;
    expect(s[0]! * 1 + s[1]! * 3).toBeCloseTo(2, 9);
    expect(s[1]).toBeCloseTo(0.5, 9);
    expect(
      splitArea(
        [
          { profit: 1, water: 3 },
          { profit: 1, water: 3 },
        ],
        0.5,
      ),
    ).toBeNull();
  });
});

// An L-shaped plot of roughly 1.2 acres near Ballia (concave on purpose).
const plot = [
  { lat: 25.76, lng: 84.15 },
  { lat: 25.76, lng: 84.1509 },
  { lat: 25.7606, lng: 84.1509 },
  { lat: 25.7606, lng: 84.1504 },
  { lat: 25.7612, lng: 84.1504 },
  { lat: 25.7612, lng: 84.15 },
];

describe('M4 layout', () => {
  const parts = [
    { cropId: 'maize', share: 0.6, role: 'main' as const, spacingM: { row: 0.6, plant: 0.2 } },
    { cropId: 'moong', share: 0.4, role: 'intercrop' as const, spacingM: { row: 0.3, plant: 0.1 } },
  ];

  for (const pattern of ['rows', 'grid', 'border', 'alley', 'beds'] as const) {
    it(`${pattern}: areas add up to the plot ± 1% and follow the shares`, () => {
      const ps =
        pattern === 'border' ? [parts[0]!, { ...parts[1]!, role: 'border' as const }] : parts;
      const out = layoutPlot(plot, pattern, ps);
      const sum = out.features.reduce((a, f) => a + f.properties.areaSqm, 0);
      expect(Math.abs(sum - out.plotSqm) / out.plotSqm).toBeLessThan(0.01);
      for (const f of out.features)
        expect(Math.abs(f.properties.areaSqm / out.plotSqm - f.properties.share)).toBeLessThan(
          0.01,
        );
      // Each strip lies inside the plot: geodesic area of every polygon is positive.
      for (const f of out.features)
        for (const poly of f.geometry.coordinates)
          expect(
            turfArea({
              type: 'Feature',
              geometry: { type: 'Polygon', coordinates: poly },
              properties: {},
            }),
          ).toBeGreaterThan(0);
    });
  }

  it('rows repeat the crops; border puts the border crop on both outer strips', () => {
    expect(layoutPlot(plot, 'rows', parts).features.map((f) => f.properties.strips)).toEqual([
      3, 3,
    ]);
    const b = layoutPlot(plot, 'border', [parts[0]!, { ...parts[1]!, role: 'border' }]);
    expect(b.features.map((f) => f.properties.strips)).toEqual([1, 2]);
  });

  it('plant counts match spacing; no spacing → null', () => {
    const out = layoutPlot(plot, 'grid', [parts[0]!, { cropId: 'x', share: 0.4 }]);
    const maize = out.features[0]!.properties;
    expect(maize.plantCount).toBe(Math.floor(maize.areaSqm / (0.6 * 0.2)));
    expect(out.features[1]!.properties.plantCount).toBeNull();
  });
});
