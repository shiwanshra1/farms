import { describe, expect, it } from 'vitest';
import { inWindow, scanForecast } from '../src';

const day = (
  date: string,
  o: Partial<{ tMaxC: number; tMinC: number; rainMm: number; windKmh: number }> = {},
) => ({
  date,
  tMaxC: 30,
  tMinC: 20,
  rainMm: 2,
  windKmh: 10,
  ...o,
});

describe('risk scan with PRD §8 defaults', () => {
  it('flags heavy and very heavy rain', () => {
    const flags = scanForecast([
      day('2027-08-01', { rainMm: 120 }),
      day('2027-08-02', { rainMm: 70 }),
    ]);
    expect(flags).toContainEqual({ date: '2027-08-01', threat: 'heavy_rain', severity: 'danger' });
    expect(flags).toContainEqual({ date: '2027-08-02', threat: 'heavy_rain', severity: 'warning' });
  });
  it('flags wind ≥ 40, heat ≥ 40, cold ≤ 4 and frost ≤ 2', () => {
    const flags = scanForecast([
      day('2027-01-01', { windKmh: 40 }),
      day('2027-01-02', { tMaxC: 40 }),
      day('2027-01-03', { tMinC: 4 }),
      day('2027-01-04', { tMinC: 2 }),
    ]);
    expect(flags).toEqual([
      { date: '2027-01-01', threat: 'high_wind', severity: 'warning' },
      { date: '2027-01-02', threat: 'heatwave', severity: 'warning' },
      { date: '2027-01-03', threat: 'frost', severity: 'warning' },
      { date: '2027-01-04', threat: 'frost', severity: 'danger' },
    ]);
  });
  it('handles windows that wrap the year', () => {
    expect(inWindow('12-20', { from: '12-01', to: '01-31' })).toBe(true);
    expect(inWindow('01-10', { from: '12-01', to: '01-31' })).toBe(true);
    expect(inWindow('06-10', { from: '12-01', to: '01-31' })).toBe(false);
  });
});
