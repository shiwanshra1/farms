import { describe, expect, it } from 'vitest';
import { priceForecast, type DailyPoint, type ForecastContext, type MonthlyPoint } from '@anvaddya/shared';
import { cleanSeries, seasonalIndex, seasonalNaiveTrend, shortTrend, theilSen } from '../src/forecast';

const ctx: ForecastContext = { commodity: 'Wheat', districtLgd: '126', basis: 'district', asOf: '2026-11', horizon: 6 };

/** Monthly series ending 2026-11, `n` months long, price from the month offset (0 = first). */
function monthly(n: number, f: (k: number, calMonth: number) => number, days = 20): MonthlyPoint[] {
  const end = 2026 * 12 + 10;
  return Array.from({ length: n }, (_, k) => {
    const i = end - (n - 1) + k;
    return { month: `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, median: Math.round(f(k, i % 12)), days };
  });
}
// Pure seasonal shape: high before harvest (Jan–Mar), low at harvest (Apr–May). Mean 1.
const SHAPE = [1.12, 1.15, 1.1, 0.86, 0.84, 0.92, 0.97, 1.0, 1.0, 1.0, 1.02, 1.02];
const shapeMean = SHAPE.reduce((a, b) => a + b, 0) / 12;
const S = SHAPE.map((x) => x / shapeMean);

describe('seasonal-naive-trend@1 (UX 1.1 §9.1, §9.3)', () => {
  it('flat series: flat forecast, no best month, valid against the shared schema', () => {
    const f = seasonalNaiveTrend.forecast(monthly(60, () => 2000), ctx)!;
    expect(priceForecast.parse(f)).toBeTruthy();
    expect(f.points.map((p) => p.mid)).toEqual(Array(6).fill(2000));
    expect(f.bestPeriod).toBeNull();
    expect(f.yearsUsed).toBeGreaterThanOrEqual(5);
    expect(f.points[0]!.period).toBe('2026-12');
    expect(f.asOf).toBe('2026-11-30');
  });

  it('pure seasonal series: the index is recovered within 2%', () => {
    const s = seasonalIndex(cleanSeries(monthly(72, (_, m) => 2000 * S[m]!)));
    for (let m = 0; m < 12; m++) expect(Math.abs(s[m]! - S[m]!)).toBeLessThan(0.02);
  });

  it('wheat-like: the best month is before the harvest (Jan–Mar), with up-chances from ≥ 3 years', () => {
    const f = seasonalNaiveTrend.forecast(monthly(72, (_, m) => 2200 * S[m]!), ctx)!;
    expect(['2027-01', '2027-02', '2027-03']).toContain(f.bestPeriod);
    expect(f.bestPeriod).toBe('2027-02');
    expect(f.upChance?.['2027-02']).toBe(1);
  });

  it('trending series: follows the trend but damped and capped at 3%/month', () => {
    const f = seasonalNaiveTrend.forecast(monthly(48, (k) => 1000 + 40 * k), ctx)!;
    const last = 1000 + 40 * 47;
    // Level = mean of the last 3 months, so it starts about a month behind; then damped steps.
    expect(f.points[0]!.mid).toBeGreaterThan(last - 60);
    const steps = f.points.slice(1).map((p, i) => p.mid - f.points[i]!.mid);
    expect(steps[0]!).toBeGreaterThan(0);
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeLessThanOrEqual(steps[i - 1]! + 1);
    expect(f.points[5]!.mid).toBeLessThan(last + 6 * 40);
  });

  it('short series → null (the route falls back to the district, then the state)', () => {
    expect(seasonalNaiveTrend.forecast(monthly(11, () => 2000), ctx)).toBeNull();
    // Thin months (< 3 trading days) do not count.
    expect(seasonalNaiveTrend.forecast(monthly(30, () => 2000, 2), ctx)).toBeNull();
  });

  it('gappy series: still forecasts from what is there', () => {
    const gappy = monthly(60, (_, m) => 2000 * S[m]!).filter((_, k) => k % 3 !== 1);
    const f = seasonalNaiveTrend.forecast(gappy, ctx)!;
    expect(f).not.toBeNull();
    expect(f.points).toHaveLength(6);
    for (const p of f.points) expect(p.p10).toBeLessThanOrEqual(p.mid);
  });

  it('a one-month spike is winsorised and barely moves the forecast', () => {
    const base = seasonalNaiveTrend.forecast(monthly(60, () => 2000), ctx)!;
    const spiky = seasonalNaiveTrend.forecast(monthly(60, (k) => (k === 30 ? 9000 : 2000)), ctx)!;
    expect(Math.abs(spiky.points[0]!.mid - base.points[0]!.mid)).toBeLessThan(40);
  });

  it('tomato-like volatile series: wide band, a best month, every band ordered', () => {
    let x = 7;
    const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const f = seasonalNaiveTrend.forecast(monthly(72, (_, m) => 1500 * (m >= 9 ? 1.6 : 0.8) * (0.6 + 0.8 * rnd())), { ...ctx, commodity: 'Tomato' })!;
    expect(f.bestPeriod).not.toBeNull();
    for (const p of f.points) {
      expect(p.p10).toBeLessThanOrEqual(p.mid);
      expect(p.p90).toBeGreaterThanOrEqual(p.mid);
    }
    expect((f.points[0]!.p90 - f.points[0]!.p10) / f.points[0]!.mid).toBeGreaterThan(0.2);
  });
});

describe('short-trend@1 (UX 1.1 §9.1A)', () => {
  const daily = (n: number, f: (k: number) => number): DailyPoint[] =>
    Array.from({ length: n }, (_, k) => ({ date: new Date(Date.UTC(2026, 8, 1) + k * 86_400_000).toISOString().slice(0, 10), modal: Math.round(f(k)) }));

  it('30 daily points after the last day, damped slope, valid schema', () => {
    const f = shortTrend.forecast(daily(90, (k) => 2000 + 5 * k), { ...ctx, horizon: 30 })!;
    expect(priceForecast.parse(f).granularity).toBe('day');
    expect(f.points).toHaveLength(30);
    expect(f.points[0]!.period).toBe('2026-11-30');
    expect(f.points[29]!.mid).toBeLessThan(2000 + 5 * 89 + 5 * 30);
    expect(f.points[29]!.mid).toBeGreaterThan(f.points[0]!.mid);
  });

  it('too few days → null; Theil–Sen ignores one outlier', () => {
    expect(shortTrend.forecast(daily(10, () => 2000), ctx)).toBeNull();
    expect(theilSen([0, 1, 2, 3, 4], [0, 1, 2, 30, 4])).toBe(1);
  });
});
