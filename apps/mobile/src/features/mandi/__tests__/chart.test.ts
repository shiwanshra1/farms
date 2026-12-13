import { chartLayout } from '../chart';

describe('chartLayout', () => {
  it('places one bar per month, tallest for the highest price, and the expected band', () => {
    const l = chartLayout(
      [
        { month: '2025-12', median: 2400 },
        { month: '2026-06', median: 2200 },
        { month: '2026-12', median: 2800 },
      ],
      { low: 2300, high: 2500 },
      300,
      100,
    );
    expect(l.bars).toHaveLength(3);
    expect(l.bars[2]!.h).toBe(100);
    expect(l.bars[1]!.h).toBeLessThan(l.bars[0]!.h);
    expect(l.band!.y).toBeLessThan(l.bars[0]!.y + 1);
    expect([l.min, l.max]).toEqual([2200, 2800]);
  });
  it('is empty without data', () => {
    expect(chartLayout([], null).bars).toEqual([]);
  });
});
