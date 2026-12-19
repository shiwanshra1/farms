import { describe, expect, it } from 'vitest';
import { nextSeasonAfter, rotationBonuses, rotationShortlist } from '../src/ml/next';
import type { RotationRule } from '../src/content';

const reason = (en: string) => ({ hi: en, en });
const crops = [
  { id: 'wheat', family: 'cereal' },
  { id: 'paddy', family: 'cereal' },
  { id: 'moong', family: 'pulse' },
  { id: 'mustard', family: 'oilseed' },
  { id: 'potato', family: 'vegetable' },
];
const rules: RotationRule[] = [
  { id: 'cereal-then-pulse', after: { family: 'cereal' }, next: [{ family: 'pulse' }], kind: 'prefer', bonus: 0.3, reason: reason('nitrogen back') },
  { id: 'cereal-then-oilseed', after: { family: 'cereal' }, next: [{ family: 'oilseed' }], kind: 'prefer', bonus: 0.15, reason: reason('breaks pests') },
  { id: 'wheat-then-moong', after: { cropId: 'wheat' }, next: [{ cropId: 'moong' }], kind: 'prefer', bonus: 0.9, reason: reason('short gap crop') },
  { id: 'cereal-twice', after: { family: 'cereal' }, next: [{ family: 'cereal' }], kind: 'avoid', bonus: -0.2, reason: reason('same pests') },
];

describe('B16 M-NEXT rotation', () => {
  it('after a harvested wheat plan a legume then an oilseed come first, with their soil reasons', () => {
    const list = rotationShortlist('wheat', crops, rules);
    expect(list.map((p) => p.cropId)).toEqual(['moong', 'mustard', 'potato', 'paddy']);
    expect(list[0]!.bonus).toBe(1); // 0.3 + 0.9, clamped to 1
    expect(list[0]!.rules.map((r) => r.id)).toEqual(['wheat-then-moong', 'cereal-then-pulse']);
    expect(list[1]!.rules[0]!.reason.en).toBe('breaks pests');
    expect(list.at(-1)).toMatchObject({ cropId: 'paddy', bonus: -0.2 });
  });

  it('no last crop or no rules: every bonus is 0', () => {
    expect([...rotationBonuses(null, crops, rules).values()].every((p) => p.bonus === 0)).toBe(true);
    expect([...rotationBonuses('wheat', crops, undefined).values()].every((p) => p.bonus === 0)).toBe(true);
  });

  it('candidates limit the list (crops of this region only)', () => {
    expect(rotationShortlist('wheat', crops, rules, ['potato', 'mustard']).map((p) => p.cropId)).toEqual(['mustard', 'potato']);
  });

  it('next season after a date', () => {
    expect(nextSeasonAfter('2027-04-10')).toEqual({ season: 'kharif', year: 2027, sowDate: '2027-06-15' });
    expect(nextSeasonAfter('2026-12-19')).toEqual({ season: 'zaid', year: 2027, sowDate: '2027-03-01' });
    expect(nextSeasonAfter('2027-09-30')).toEqual({ season: 'rabi', year: 2027, sowDate: '2027-10-25' });
  });
});
