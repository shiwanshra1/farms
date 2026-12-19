import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exportsContent, exportSuit, landSuits, suitabilityBaseline, type Crop, type CropRegionVariant, type EngineSnapshot } from '../src';

const load = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../../content/data/${f}`, import.meta.url), 'utf8')) as T;
const content = { crops: load<Crop[]>('crops.json'), variants: load<CropRegionVariant[]>('variants.json') };
const field = (p: Partial<EngineSnapshot['plot']> = {}): EngineSnapshot => ({
  plot: { agroRegionId: 'middle-gangetic-up', districtId: 'up-ballia', soilType: 'loamy', waterSources: ['canal', 'tubewell'], ...p },
  targetSowDate: '2026-11-10',
  history: [],
});

describe('A32 export: "Your land suits this" (M-SUIT with the content threshold)', () => {
  it('is the best M-SUIT baseline of the crop over the fields, each variant at its own sowing window', () => {
    const s = exportSuit('onion', [field()], content);
    const v = content.variants.filter((x) => x.cropId === 'onion' && x.agroRegionId === 'middle-gangetic-up');
    const crop = content.crops.find((c) => c.id === 'onion')!;
    const want = Math.max(...v.map((variant) => suitabilityBaseline({ crop, variant, plot: field().plot, targetSowDate: `2026-${variant.sowingWindow.from}` }).value));
    expect(s).toBeCloseTo(want, 10);
    expect(s).toBeGreaterThan(0);
  });
  it('takes the better of two fields', () => {
    const dry = field({ soilType: 'sandy', waterSources: ['rainfed'] });
    const one = exportSuit('onion', [dry], content)!;
    const both = exportSuit('onion', [dry, field()], content)!;
    expect(both).toBeGreaterThanOrEqual(one);
    expect(both).toBe(exportSuit('onion', [field()], content));
  });
  it('null without plan inputs, an unknown crop, or no variant in the region', () => {
    expect(exportSuit('onion', [], content)).toBeNull();
    expect(exportSuit('saffron', [field()], content)).toBeNull();
    expect(exportSuit('grapes', [field()], content)).toBeNull();
  });
  it('the badge shows only at or above the threshold', () => {
    expect(landSuits(0.6, 0.6)).toBe(true);
    expect(landSuits(0.59, 0.6)).toBe(false);
    expect(landSuits(null, 0)).toBe(false);
  });
  it('the content file parses (PLACEHOLDER products, a threshold in 0–1)', () => {
    const c = exportsContent.parse(load('exports.json'));
    expect(c.suitThreshold).toBeGreaterThan(0);
    expect(c.products.length).toBeGreaterThan(0);
    for (const p of c.products) if (p.cropId) expect(content.crops.some((x) => x.id === p.cropId)).toBe(true);
  });
});
