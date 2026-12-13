import { describe, expect, it } from 'vitest';
import type { PlaceVillage } from '@anvaddya/shared';
import { matchVillages, MIN_OPEN_CHAIN, stitchRings } from '../src/places/osm';

describe('D3 OSM helpers', () => {
  it('stitches ways in any order and direction into closed rings; drops open ones', () => {
    expect(stitchRings([[1, 2, 3], [5, 4, 3], [5, 6, 1], [7, 8]])).toEqual([[1, 2, 3, 4, 5, 6, 1]]);
    expect(stitchRings([[1, 2, 3, 1], [4, 5, 6, 4]])).toHaveLength(2);
    // A long border with one way missing is closed across the gap; a short open piece is not.
    const long = Array.from({ length: MIN_OPEN_CHAIN }, (_, i) => i + 100);
    expect(stitchRings([long.slice(0, 30), long.slice(29)])[0]).toEqual([...long, 100]);
  });

  it('matches by English or local name inside the district; skips ambiguous names and conflicts', () => {
    const villages = new Map<string, PlaceVillage[]>([
      ['146', [['1001', 'Haldi', 'हल्दी', '801', null], ['1002', 'Bairia', 'बैरिया', '801', null], ['1005', 'Rampur', '', '801', null], ['1006', 'Rampur', '', '802', null], ['1007', 'Sonbarsa', '', '801', null]]],
    ]);
    const inBallia = (lng: number) => (lng > 84 ? '146' : null);
    const m = matchVillages(
      [
        { lat: 25.76, lng: 84.15, names: ['Haldee', 'हल्दी'] }, // local name matches
        { lat: 25.82, lng: 84.3, names: ['Bairiya'] }, // spelling normalised (iya/ia? no) → no match
        { lat: 25.83, lng: 84.31, names: ['Bairia'] },
        { lat: 25.7, lng: 84.1, names: ['Rampur'] }, // two LGD Rampurs → ambiguous
        { lat: 25.7, lng: 83.9, names: ['Haldi'] }, // outside the district
        { lat: 25.6, lng: 84.2, names: ['Sonbarsa'] },
        { lat: 25.9, lng: 84.45, names: ['Sonbarsa'] }, // 30+ km from the first → conflict, both dropped
      ],
      (lng) => inBallia(lng),
      villages,
    );
    expect([...m.coords.keys()].sort()).toEqual(['1001', '1002']);
    expect(m.coords.get('1001')).toEqual([25.76, 84.15]);
    expect([m.ambiguous, m.conflicts, m.placesInDistricts]).toEqual([1, 1, 6]);
  });
});
