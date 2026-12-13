import { normalisePlaceName } from '@anvaddya/shared';
import { hasDevanagari, toLatin } from '../translit';

describe('toLatin', () => {
  it.each([
    ['बलिया', 'ballia'],
    ['रसड़ा', 'rasra'],
    ['करनाल', 'karnal'],
    ['नागपुर', 'nagpur'],
    ['सिकंदरपुर', 'sikandarpur'],
  ])('%s ≈ %s', (hi, en) => {
    const a = normalisePlaceName(toLatin(hi));
    const b = normalisePlaceName(en);
    // Close enough for a 2-edit match.
    expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(2);
    expect(a.slice(0, 2)).toBe(b.slice(0, 2));
  });
  it('detects Devanagari', () => {
    expect(hasDevanagari('बलिया')).toBe(true);
    expect(hasDevanagari('Ballia')).toBe(false);
  });
});
