import type { DaySummary } from '@anvaddya/shared';
import { CELL_FRESH_MS, loadPlotWeather, type WeatherDeps } from '../plotWeather';

jest.mock('@/lib/firebase', () => ({ firestore: jest.fn(), auth: jest.fn() }));

const day = (date: string): DaySummary => ({ date, tMinC: 10, tMaxC: 24, rainMm: 0, windKmh: 8 });
const TODAY = '2027-01-05';
const homeDays = [day('2027-01-04'), day('2027-01-05'), day('2027-01-06')];
const home = { weather: { cell: 'home-cell', days: homeDays, risk: false } };
const NOW = Date.parse('2027-01-05T06:00:00Z');

function deps(over: Partial<WeatherDeps> = {}) {
  const calls: string[] = [];
  const d: WeatherDeps = {
    fromCache: jest.fn(async () => (calls.push('cache'), null)),
    fromServer: jest.fn(async () => (calls.push('server'), { days: [day('2027-01-05')], fetchedAtMs: NOW })),
    fromApi: jest.fn(async () => (calls.push('api'), [day('2027-01-05'), day('2027-01-06')])),
    now: () => NOW,
    ...over,
  };
  return { d, calls };
}

describe('loadPlotWeather (A20)', () => {
  it('same cell as home → the home days from today, no reads at all', async () => {
    const { d, calls } = deps();
    const r = await loadPlotWeather('home-cell', home, TODAY, d);
    expect(r).toEqual({ days: [day('2027-01-05'), day('2027-01-06')], source: 'home', offline: false });
    expect(calls).toEqual([]);
  });

  it('another cell, fresh in the phone cache → no billed read', async () => {
    const { d, calls } = deps({ fromCache: async () => (calls.push('cache'), { days: [day('2027-01-05')], fetchedAtMs: NOW - 3600_000 }) });
    const r = await loadPlotWeather('far-cell', home, TODAY, d);
    expect(r.source).toBe('cell');
    expect(calls).toEqual(['cache']);
  });

  it('stale cache → one server read', async () => {
    const { d, calls } = deps({ fromCache: async () => (calls.push('cache'), { days: [day('2027-01-05')], fetchedAtMs: NOW - CELL_FRESH_MS - 1 }) });
    const r = await loadPlotWeather('far-cell', home, TODAY, d);
    expect(r).toMatchObject({ source: 'cell', offline: false });
    expect(calls).toEqual(['cache', 'server']);
  });

  it('never scanned → the Worker fetches it', async () => {
    const { d, calls } = deps({ fromServer: async () => (calls.push('server'), null) });
    const r = await loadPlotWeather('new-cell', home, TODAY, d);
    expect(r).toMatchObject({ source: 'api', offline: false });
    expect(r.days).toHaveLength(2);
    expect(calls).toEqual(['cache', 'server', 'api']);
  });

  it('offline → the saved days with the offline flag', async () => {
    const { d } = deps({
      fromCache: async () => ({ days: [day('2027-01-05'), day('2027-01-06')], fetchedAtMs: NOW - 2 * CELL_FRESH_MS }),
      fromServer: async () => {
        throw new Error('unavailable');
      },
    });
    expect(await loadPlotWeather('far-cell', home, TODAY, d)).toMatchObject({ offline: true, days: [day('2027-01-05'), day('2027-01-06')] });
  });
});
