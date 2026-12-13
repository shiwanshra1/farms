import { describe, expect, it } from 'vitest';
import { coord4, fetchMetForecast, istDate, skyOf, summarizeHours, summarizeMet, weatherNowFrom, type MetForecast } from '../src/metno';
import { eventSeverity, playbookSteps, stageSensitivity, threatWindows } from '../src/risk';

const entry = (time: string, t: number, wind: number, rain: number, symbol: string, six = false) => ({
  time,
  data: {
    instant: { details: { air_temperature: t, wind_speed: wind } },
    ...(six
      ? { next_6_hours: { summary: { symbol_code: symbol }, details: { precipitation_amount: rain } } }
      : { next_1_hours: { summary: { symbol_code: symbol }, details: { precipitation_amount: rain } } }),
  },
});

// 13 Dec 20:00 UTC = 14 Dec 01:30 IST. Hourly first, then 6-hourly.
const forecast: MetForecast = {
  properties: {
    timeseries: [
      entry('2026-12-13T17:00:00Z', 14, 2, 0, 'clearsky_night'), // 22:30 IST 13 Dec
      entry('2026-12-13T20:00:00Z', 12, 3, 5, 'rain'), // 14 Dec
      entry('2026-12-13T21:00:00Z', 11, 12, 30, 'heavyrainandthunder'), // 14 Dec
      entry('2026-12-14T06:00:00Z', 24, 5, 35, 'heavyrain', true), // 14 Dec, 6 h
      entry('2026-12-14T18:30:00Z', 15, 4, 1, 'partlycloudy_night', true), // 15 Dec 00:00 IST
    ],
  },
};

describe('MET Norway', () => {
  it('truncates to 4 decimals and dates in IST', () => {
    expect(coord4(25.758129)).toBe(25.7581);
    expect(coord4(-0.00009)).toBe(-0);
    expect(istDate('2026-12-13T18:29:00Z')).toBe('2026-12-13');
    expect(istDate('2026-12-13T18:30:00Z')).toBe('2026-12-14');
  });

  it('summarizes per IST day: max/min, rain sum, km/h wind, worst symbol', () => {
    const days = summarizeMet(forecast);
    expect(days.map((d) => d.date)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15']);
    expect(days[1]).toEqual({ date: '2026-12-14', tMaxC: 24, tMinC: 11, rainMm: 70, windKmh: 43.2, symbol: 'heavyrainandthunder' });
    expect(days[2]!.symbol).toBe('partlycloudy');
  });

  it('sends the User-Agent and If-Modified-Since, keeps Expires, and handles 304', async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      seen.push({ url, headers: init.headers as Record<string, string> });
      return seen.length === 1
        ? new Response(JSON.stringify(forecast), { status: 200, headers: { expires: 'Sun, 13 Dec 2026 10:00:00 GMT', 'last-modified': 'Sun, 13 Dec 2026 09:00:00 GMT' } })
        : new Response(null, { status: 304, headers: { expires: 'Sun, 13 Dec 2026 11:00:00 GMT' } });
    }) as unknown as typeof fetch;
    const now = new Date('2026-12-13T09:05:00Z');
    const a = await fetchMetForecast(25.758129, 84.149881, { userAgent: 'Test/1.0', fetchImpl: f, now });
    expect(seen[0]!.url).toBe('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=25.7581&lon=84.1498');
    expect(seen[0]!.headers['user-agent']).toBe('Test/1.0');
    expect(a).toMatchObject({ status: 'ok', lastModified: 'Sun, 13 Dec 2026 09:00:00 GMT' });
    expect(a.status === 'ok' && a.hours.length).toBe(3);
    expect(a.expires.toISOString()).toBe('2026-12-13T10:00:00.000Z');
    const b = await fetchMetForecast(25.75, 84.14, { userAgent: 'Test/1.0', ifModifiedSince: 'Sun, 13 Dec 2026 09:00:00 GMT', fetchImpl: f, now });
    expect(seen[1]!.headers['if-modified-since']).toBe('Sun, 13 Dec 2026 09:00:00 GMT');
    expect(b.status).toBe('not_modified');
  });
});

describe('D1 hours and weather now', () => {
  it('keeps only hourly steps, with humidity, km/h wind and symbol without day/night', () => {
    const f: MetForecast = { properties: { timeseries: [...forecast.properties.timeseries] } };
    f.properties.timeseries[0]!.data.instant.details.relative_humidity = 81.6;
    const hours = summarizeHours(f);
    expect(hours.map((h) => h.at)).toEqual(['2026-12-13T17:00:00.000Z', '2026-12-13T20:00:00.000Z', '2026-12-13T21:00:00.000Z']);
    expect(hours[0]).toEqual({ at: '2026-12-13T17:00:00.000Z', tempC: 14, windKph: 7.2, humidityPct: 82, rainMm: 0, symbol: 'clearsky' });
    expect(summarizeHours(f, 2)).toHaveLength(2);
  });

  it('sky from the MET symbol', () => {
    expect(skyOf('heavyrainandthunder')).toBe('storm');
    expect(skyOf('lightrain')).toBe('rain');
    expect(skyOf('cloudy')).toBe('cloudy');
    expect(skyOf('fog')).toBe('cloudy');
    expect(skyOf('partlycloudy')).toBe('sunny');
    expect(skyOf('fair', 1)).toBe('rain');
    expect(skyOf(undefined)).toBe('sunny');
  });

  it('now = the hour that has started; rain chance = share of the next 6 hours with rain', () => {
    const hours = Array.from({ length: 8 }, (_, k) => ({
      at: new Date(Date.UTC(2026, 11, 13, k)).toISOString(),
      tempC: 10 + k + 0.4,
      windKph: 5,
      humidityPct: 70,
      rainMm: k === 3 || k === 4 ? 1.2 : 0,
      symbol: k === 3 ? 'rain' : 'fair',
    }));
    // 02:30 UTC: hour 2 has started; hours 2..7 → 2 of 6 wet.
    expect(weatherNowFrom(hours, new Date('2026-12-13T02:30:00Z'))).toEqual({ tempC: 12, windKph: 5, humidityPct: 70, rainChancePct: 33, sky: 'sunny' });
    expect(weatherNowFrom(hours, new Date('2026-12-13T03:10:00Z'))!.sky).toBe('rain');
    // Before the first hour: use the first.
    expect(weatherNowFrom(hours, new Date('2026-12-12T23:00:00Z'))!.tempC).toBe(10);
    // A stale cell is not "now".
    expect(weatherNowFrom(hours, new Date('2026-12-15T00:00:00Z'))).toBeUndefined();
    expect(weatherNowFrom(undefined, new Date())).toBeUndefined();
    expect(weatherNowFrom([], new Date())).toBeUndefined();
  });
});

describe('risk helpers', () => {
  it('one window per threat; danger wins', () => {
    const w = threatWindows([
      { date: '2026-12-15', threat: 'heavy_rain', severity: 'warning' },
      { date: '2026-12-14', threat: 'heavy_rain', severity: 'danger' },
      { date: '2026-12-14', threat: 'high_wind', severity: 'warning' },
    ]);
    expect(w).toEqual([
      { threat: 'heavy_rain', from: '2026-12-14', to: '2026-12-15', level: 'danger' },
      { threat: 'high_wind', from: '2026-12-14', to: '2026-12-14', level: 'warning' },
    ]);
  });

  it('sensitivity and severity', () => {
    const pbs = [{ threat: 'frost' as const, stageKeys: ['flowering'] }, { threat: 'heavy_rain' as const }];
    expect(stageSensitivity('flowering', 'frost', pbs)).toBe(1);
    expect(stageSensitivity('vegetative', 'frost', pbs)).toBe(0.5);
    expect(stageSensitivity('vegetative', 'heavy_rain', pbs)).toBe(1);
    expect(stageSensitivity(undefined, 'heavy_rain', pbs)).toBe(0.5);
    expect(eventSeverity('danger', 1)).toBe(3);
    expect(eventSeverity('warning', 1)).toBe(2);
    expect(eventSeverity('warning', 0.5)).toBe(1);
    expect(eventSeverity('danger', 0.5)).toBe(2);
  });

  it('playbook steps prefer the stage', () => {
    const pbs = [
      { id: 'a', threat: 'frost' as const, stageKeys: ['vegetative'], steps: [{ en: 'A', hi: 'अ' }] },
      { id: 'b', threat: 'frost' as const, stageKeys: ['flowering'], steps: [{ en: 'B', hi: 'ब' }] },
    ];
    expect(playbookSteps('frost', 'flowering', pbs)).toEqual([{ en: 'B', hi: 'ब' }]);
    expect(playbookSteps('frost', undefined, pbs)).toEqual([{ en: 'A', hi: 'अ' }]);
    expect(playbookSteps('hail', 'flowering', pbs)).toEqual([]);
  });
});
