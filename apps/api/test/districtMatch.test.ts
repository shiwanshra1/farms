import { describe, expect, it } from 'vitest';
import { jaroWinkler, matchDistricts, normaliseDistrict } from '../src/mandi/districtMatch';
import { AGMARK_DISTRICTS, contentIdForLgd, lgdForAgmark } from '../src/mandi/districtMap';

const states = [
  { lgd: '9', name: 'Uttar Pradesh' },
  { lgd: '22', name: 'Chhattisgarh' },
];
const districts = [
  { lgd: '126', name: 'Ballia', stateLgd: '9' },
  { lgd: '157', name: 'Kanpur Dehat', stateLgd: '9' },
  { lgd: '158', name: 'Kanpur Nagar', stateLgd: '9' },
  { lgd: '147', name: 'Bulandshahr', stateLgd: '9' },
  { lgd: '381', name: 'Uttar Bastar Kanker', stateLgd: '22' },
];

describe('Agmarknet → LGD district matching (UX 1.1 §7.4)', () => {
  it('normalises brackets as words and drops punctuation', () => {
    expect(normaliseDistrict('Kanpur(Dehat)')).toBe('kanpur dehat');
    expect(normaliseDistrict('Y.S.R. Kadapa')).toBe('y s r kadapa');
  });

  it('Jaro-Winkler: identical 1, close spellings ≥ 0.9, different names low', () => {
    expect(jaroWinkler('ballia', 'ballia')).toBe(1);
    expect(jaroWinkler('bulandshahar', 'bulandshahr')).toBeGreaterThanOrEqual(0.9);
    expect(jaroWinkler('ballia', 'karnal')).toBeLessThan(0.6);
  });

  it('matches within the state, keeps Kanpur Dehat apart from Kanpur Nagar, applies overrides, lists the rest', () => {
    const r = matchDistricts(
      [
        ['Uttar Pradesh', 'Ballia'],
        ['Uttar Pradesh', 'Kanpur(Dehat)'],
        ['Uttar Pradesh', 'Bulandshahar'],
        ['Chattisgarh', 'Kanker'],
        ['Chattisgarh', 'Raigarh'],
        ['Atlantis', 'Ballia'],
      ],
      states,
      districts,
      { 'Chattisgarh|Kanker': '381' },
    );
    expect(r.map).toEqual({
      'Uttar Pradesh|Ballia': ['9', '126'],
      'Uttar Pradesh|Kanpur(Dehat)': ['9', '157'],
      'Uttar Pradesh|Bulandshahar': ['9', '147'],
      'Chattisgarh|Kanker': ['22', '381'],
    });
    expect(r.unmatched).toEqual(['Atlantis|Ballia', 'Chattisgarh|Raigarh']);
  });

  it('the committed map knows the launch districts', () => {
    expect(lgdForAgmark('Uttar Pradesh', 'Ballia')).toEqual(['9', '126']);
    expect(contentIdForLgd(AGMARK_DISTRICTS.content['hr-karnal']!)).toBe('hr-karnal');
    expect(AGMARK_DISTRICTS.unmatched).toEqual([]);
  });
});
