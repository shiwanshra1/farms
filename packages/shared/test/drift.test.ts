import { describe, expect, it } from 'vitest';
import { binIndex, driftReport, histOf, inputHist, mergeHist, outcomeStats, psi } from '../src';

const ref = { rain: { edges: [500, 800, 1100], counts: [10, 45, 40, 5, 0] } };

describe('M8 drift maths', () => {
  it('bins like the training script (bisect right), missing last', () => {
    expect(
      [100, 500, 799.9, 800, 1100, 5000, null, Number.NaN].map((v) =>
        binIndex([500, 800, 1100], v),
      ),
    ).toEqual([0, 1, 1, 2, 3, 3, 4, 4]);
  });

  it('histograms and merges live inputs with the reference edges', () => {
    const h = histOf([{ rain: 600 }, { rain: null }, { rain: 1200 }, { other: 1 }], ref);
    expect(h).toEqual({ rain: [0, 1, 0, 1, 2] });
    expect(mergeHist(h, { rain: [1, 1, 1, 1, 1] })).toEqual({ rain: [1, 2, 1, 2, 3] });
    expect(mergeHist({ rain: [1, 2] }, h)).toEqual(h); // other edges: the new counts win
  });

  it('PSI is 0 for the same shape and large for a shifted one', () => {
    expect(psi([10, 45, 40, 5, 0], [20, 90, 80, 10, 0])).toBe(0);
    expect(psi([10, 45, 40, 5, 0], [80, 10, 5, 5, 0])).toBeGreaterThan(0.25);
    expect(psi([1, 2], [])).toBe(0);
  });

  it('flags only with enough rows and a shifted feature', () => {
    const same = driftReport(ref, { rain: [10, 45, 40, 5, 0] });
    expect(same).toMatchObject({ rows: 100, flagged: false });
    const dry = driftReport(ref, { rain: [80, 10, 5, 5, 0] });
    expect(dry.flagged).toBe(true);
    expect(dry.top[0]!.feature).toBe('rain');
    expect(driftReport(ref, { rain: [8, 1, 1, 0, 0] }).flagged).toBe(false); // 10 rows < 50
  });

  it('outcome coverage and error', () => {
    expect(
      outcomeStats([
        { p10: 10, p50: 12, p90: 14, actual: 13 },
        { p10: 10, p50: 12, p90: 14, actual: 18 },
      ]),
    ).toEqual({ n: 2, inside: 1, absErr: 7 });
  });

  it('a reference histogram must have edges + 2 counts and rising edges', () => {
    expect(inputHist.safeParse(ref.rain).success).toBe(true);
    expect(inputHist.safeParse({ edges: [1, 2], counts: [1, 2] }).success).toBe(false);
    expect(inputHist.safeParse({ edges: [2, 1], counts: [0, 0, 0, 0] }).success).toBe(false);
  });
});
