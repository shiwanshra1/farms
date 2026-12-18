import * as data from '@anvaddya/content';
import { agroRegionFor, districtSoilTable, emptyAnswers, historyDocs, lastTwoSeasons, parseYield, plotDoc, regionCrops, soilGuess, toggle } from '../farm';
import { checkPlot } from '@/features/plots/draw';
import type { District } from '@anvaddya/shared';

const table = districtSoilTable.parse(data.districtSoil);
const districts = data.districts as unknown as District[];
const LAT = 25.76;
const LNG = 84.15;
const corners = [
  { lat: LAT, lng: LNG },
  { lat: LAT, lng: LNG + 0.0008 },
  { lat: LAT + 0.0006, lng: LNG + 0.0008 },
  { lat: LAT + 0.0006, lng: LNG },
];

describe('F06–F08 logic', () => {
  it('soil guess: the district row, else the state fallback, else none', () => {
    const ballia = soilGuess(table, 'up-ballia', 'UP')!;
    expect(ballia.soil).toBe('alluvial');
    expect(ballia.others.slice(0, 2)).toEqual(['loamy', 'clay']);
    expect(ballia.others).not.toContain('alluvial');
    expect(ballia.others).not.toContain('unknown');
    expect(ballia.note?.en).toMatch(/alluvial/i);
    const state = Object.entries(table.byStateFallback)[0]!;
    expect(soilGuess(table, 'nowhere', state[0])?.soil).toBe(state[1]);
    expect(soilGuess(table, 'nowhere', 'XX')).toBeNull();
    expect(soilGuess(null, 'up-ballia', 'UP')).toBeNull();
  });

  it('last two seasons by date', () => {
    expect(lastTwoSeasons('2026-12-13')).toEqual([{ season: 'kharif', year: 2026 }, { season: 'rabi', year: 2025 }]);
    expect(lastTwoSeasons('2027-02-01')).toEqual([{ season: 'kharif', year: 2026 }, { season: 'rabi', year: 2025 }]);
    expect(lastTwoSeasons('2027-07-01')).toEqual([{ season: 'rabi', year: 2026 }, { season: 'kharif', year: 2026 }]);
  });

  it('builds a plot doc the shared schema accepts, with zone only when the farmer has one', () => {
    const check = checkPlot(corners, 'UP');
    if (!check.ok) throw new Error(check.problem);
    const draft = { id: 'p1', name: 'Field 1', boundary: corners, mode: 'tap' as const, ...check.geometry };
    const answers = { ...emptyAnswers(null, '2026-12-13'), soil: 'loamy' as const, soilSource: 'farmer' as const, water: ['canal' as const] };
    const doc = plotDoc(draft, answers, { stateId: 'UP', districtId: 'up-ballia' }, districts);
    expect(doc).toMatchObject({ agroRegionId: 'middle-gangetic-up', soilType: 'loamy', soilSource: 'farmer', waterSources: ['canal'], localUnit: 'bigha' });
    expect(doc).not.toHaveProperty('zoneId');
    expect(plotDoc(draft, answers, { stateId: 'UP', districtId: 'up-ballia', zoneId: 'z1' }, districts).zoneId).toBe('z1');
    expect(() => plotDoc(draft, { ...answers, water: [] }, { stateId: 'UP', districtId: 'up-ballia' }, districts)).toThrow();
  });

  it('C12a: a pilot district without its own content entry takes its state default region', () => {
    const check = checkPlot(corners, 'UP');
    if (!check.ok) throw new Error(check.problem);
    const draft = { id: 'p1', name: 'Field 1', boundary: corners, mode: 'tap' as const, ...check.geometry };
    const answers = { ...emptyAnswers(null, '2026-12-13'), soil: 'loamy' as const, soilSource: 'farmer' as const, water: ['canal' as const] };
    const byState = { UP: 'middle-gangetic-up', MP: 'malwa-mp' };
    // Mau (LGD 168) has no content district of its own.
    expect(plotDoc(draft, answers, { stateId: 'UP', districtId: '168' }, districts, byState).agroRegionId).toBe('middle-gangetic-up');
    expect(agroRegionFor(districts, byState, 'rj-ganganagar', 'RJ')).toBe('north-west-irrigated-rj');
    expect(() => plotDoc(draft, answers, { stateId: 'TN', districtId: '999' }, districts, byState)).toThrow(/not in bundle/);
  });

  it('history: blank seasons skipped; yields parsed, Devanagari digits too', () => {
    expect(parseYield('12.5')).toBe(12.5);
    expect(parseYield('१२')).toBe(12);
    expect(parseYield('')).toBeNull();
    expect(parseYield('abc')).toBeNull();
    const docs = historyDocs('p1', [
      { season: 'kharif', year: 2026, cropId: 'paddy', yieldText: '18', unit: 'quintal', problems: ['flood'] },
      { season: 'rabi', year: 2025, cropId: '', yieldText: '', unit: 'quintal', problems: [] },
    ]);
    expect(docs).toEqual([
      { id: 'p1_kharif_2026', data: expect.objectContaining({ cropId: 'paddy', yieldPerAcre: 18, problems: ['flood'], unit: 'quintal' }) },
    ]);
  });

  it('region crops, and toggle', () => {
    const crops = regionCrops(data.crops as { id: string }[], data.variants as { cropId: string; agroRegionId: string }[], 'middle-gangetic-up');
    expect(crops.map((c) => c.id)).toContain('wheat');
    expect(crops.map((c) => c.id)).not.toContain('tea');
    expect(regionCrops([{ id: 'a' }], [], 'x')).toEqual([{ id: 'a' }]);
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
  });
});
