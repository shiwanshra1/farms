import { describe, expect, it } from 'vitest';
import { serviceCellsFor } from '../src/bookings/partner';

describe('A28 service area', () => {
  it('radius → res-7 cells, all under the 400 cap', () => {
    const c = { lat: 25.76, lng: 84.15 };
    expect(serviceCellsFor(c, 5)).toHaveLength(37);
    expect(serviceCellsFor(c, 10)).toHaveLength(91);
    expect(serviceCellsFor(c, 20)).toHaveLength(331);
    expect(serviceCellsFor(c, 5).every((x) => /^87/.test(x))).toBe(true);
  });
});
