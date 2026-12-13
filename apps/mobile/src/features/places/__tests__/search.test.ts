import * as content from '@anvaddya/content';
import type { District, PlaceVillage } from '@anvaddya/shared';
import { loadDistricts, loadStates, loadVillages, lookupPin, placeForContentDistrict } from '../api';
import { editDistance } from '@anvaddya/shared';
import { contentDistrictFor, rankPlace, searchDistricts, searchVillages, villagesWithPin, within2 } from '../search';

const contentDistricts = content.districts as unknown as District[];

describe('U6 village search', () => {
  it('"baliya", "बलिया", "Ballia" and "BALLIA" all find Ballia first', async () => {
    const vil = await loadVillages('9101');
    for (const q of ['baliya', 'बलिया', 'Ballia', 'BALLIA', 'ball']) {
      expect([q, searchVillages(vil, q)[0]?.village[1]]).toEqual([q, 'Ballia']);
    }
  });

  it('tolerates up to 2 spelling mistakes, not more', () => {
    expect(rankPlace('Sikandrpur', 'Sikandarpur', 'सिकंदरपुर')).toBe(3);
    expect(rankPlace('Sakindrapor', 'Sikandarpur', '')).toBeNull();
    expect(rankPlace('रसड़ा', 'Rasra', 'रसड़ा')).toBe(0);
    expect(rankPlace('रसडा', 'Rasra', 'रसड़ा')).toBe(0);
  });

  it('a 3,000-village district answers in well under 150 ms', () => {
    const big: PlaceVillage[] = Array.from({ length: 3000 }, (_, i) => [String(100000 + i), `Village ${i} Rampur Khurd`, `गाँव ${i}`, '1', null]);
    big.push(['999999', 'Ballia', 'बलिया', '1', '277001']);
    // The first search of a district builds its name index (the screen does it when the list loads).
    searchVillages(big, 'a');
    // Best of 3 per query: other test files share the CPU, so one slow run says little.
    for (const q of ['ballia', 'rampur', 'बलिया', 'vilage 12', 'baliya']) {
      let best = Infinity;
      for (let k = 0; k < 3; k++) {
        const t0 = performance.now();
        searchVillages(big, q);
        best = Math.min(best, performance.now() - t0);
      }
      expect([q, best < 150]).toEqual([q, true]);
    }
    expect(searchVillages(big, 'baliya')[0]!.village[1]).toBe('Ballia');
  });

  it('the fast 2-edit check agrees with the shared edit distance', () => {
    const words = ['ballia', 'baliya', 'balia', 'bllia', 'sikandarpur', 'sikandrpur', 'sakindrapor', 'rasra', 'rasda', 'x'];
    for (const a of words) for (const b of words) expect([a, b, within2(a, b)]).toEqual([a, b, editDistance(a, b, 2) <= 2]);
  });

  it('caps results and ignores an empty query', () => {
    const many: PlaceVillage[] = Array.from({ length: 80 }, (_, i) => [String(i + 1), `Rampur ${i}`, '', '1', null]);
    expect(searchVillages(many, 'rampur')).toHaveLength(30);
    expect(searchVillages(many, '  ')).toEqual([]);
  });

  it('districts by name in either script; PIN → villages', async () => {
    const ds = await loadDistricts('9');
    expect(searchDistricts(ds, 'गाज़ीपुर').map((d) => d.name.en)).toEqual(['Ghazipur']);
    expect(searchDistricts(ds, '')).toHaveLength(4);
    expect(villagesWithPin(await loadVillages('9101'), '277001').map((v) => v[1])).toEqual(['Ballia', 'Haldi']);
    const pin = await lookupPin('132114');
    expect([pin?.state.code, pin?.district.name.en, pin?.villages.map((v) => v[1])]).toEqual(['HR', 'Karnal', ['Gharaunda']]);
    expect(await lookupPin('000000')).toBeNull();
    expect(await lookupPin('12')).toBeNull();
  });
});

describe('U6 migration fallback', () => {
  it('a picked LGD district with our content keeps the old content id (up-ballia)', async () => {
    const [up] = (await loadStates()).filter((s) => s.code === 'UP');
    const ballia = (await loadDistricts(up!.lgd)).find((d) => d.name.en === 'Ballia')!;
    const mau = (await loadDistricts(up!.lgd)).find((d) => d.name.en === 'Mau')!;
    expect(contentDistrictFor(ballia, 'UP', contentDistricts)?.id).toBe('up-ballia');
    expect(contentDistrictFor(mau, 'UP', contentDistricts)).toBeUndefined();
    expect(contentDistrictFor(ballia, 'HR', contentDistricts)).toBeUndefined();
  });

  it('a content district maps back to its place (for "use my field’s district")', async () => {
    expect((await placeForContentDistrict('Karnal', 'HR'))?.district.name.en).toBe('Karnal');
    expect(await placeForContentDistrict('Nowhere', 'HR')).toBeNull();
  });
});
