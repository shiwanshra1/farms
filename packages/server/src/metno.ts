import type { DaySummary, HourSummary, WeatherNow } from '@anvaddya/shared';

/** MET Norway Locationforecast 2.0 `compact` (TRD §10.2). Free, no key; needs a User-Agent. */
export const METNO_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
export const FORECAST_DAYS = 10;

/** MET asks for at most 4 decimals (cache friendliness); truncate, never round up. */
export const coord4 = (x: number): number => Math.trunc(x * 1e4) / 1e4;

interface MetEntry {
  time: string;
  data: {
    instant: { details: { air_temperature?: number; wind_speed?: number; wind_speed_of_gust?: number; relative_humidity?: number } };
    next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
    next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
    next_12_hours?: { summary?: { symbol_code?: string } };
  };
}
export interface MetForecast {
  properties: { timeseries: MetEntry[] };
}

/** Worse weather ranks higher; the day keeps its worst symbol (without `_day`/`_night`). */
const SYMBOL_RANK: [RegExp, number][] = [
  [/thunder/, 9],
  [/heavyrain|heavysleet|heavysnow/, 8],
  [/rain|sleet|snow/, 6],
  [/fog/, 4],
  [/^cloudy/, 3],
  [/partlycloudy/, 2],
  [/fair/, 1],
];
const rank = (s: string): number => SYMBOL_RANK.find(([re]) => re.test(s))?.[1] ?? 0;
const baseSymbol = (s: string): string => s.replace(/_(day|night|polartwilight)$/, '');

/** Calendar day in India for an instant. */
export const istDate = (iso: string): string => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10);

const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Hourly/6-hourly series → one summary per IST day, soonest first, at most 10 days.
 * Rain uses the hourly amount where MET gives it and the 6-hour amount after that (no overlap:
 * the series switches from hourly to 6-hourly steps). Wind is m/s in the feed, km/h here.
 */
export function summarizeMet(f: MetForecast, maxDays = FORECAST_DAYS): DaySummary[] {
  const days = new Map<string, { tMax: number; tMin: number; rain: number; wind: number; gust: number; symbol: string }>();
  for (const e of f.properties.timeseries) {
    const date = istDate(e.time);
    const d = days.get(date) ?? { tMax: -Infinity, tMin: Infinity, rain: 0, wind: 0, gust: 0, symbol: '' };
    const inst = e.data.instant.details;
    if (typeof inst.air_temperature === 'number') {
      d.tMax = Math.max(d.tMax, inst.air_temperature);
      d.tMin = Math.min(d.tMin, inst.air_temperature);
    }
    if (typeof inst.wind_speed === 'number') d.wind = Math.max(d.wind, inst.wind_speed);
    if (typeof inst.wind_speed_of_gust === 'number') d.gust = Math.max(d.gust, inst.wind_speed_of_gust);
    const next = e.data.next_1_hours ?? e.data.next_6_hours;
    d.rain += next?.details?.precipitation_amount ?? 0;
    const sym = (e.data.next_1_hours ?? e.data.next_6_hours ?? e.data.next_12_hours)?.summary?.symbol_code;
    if (sym && rank(baseSymbol(sym)) >= rank(d.symbol)) d.symbol = baseSymbol(sym);
    days.set(date, d);
  }
  return [...days.entries()]
    .filter(([, d]) => Number.isFinite(d.tMax))
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, maxDays)
    .map(([date, d]) => ({
      date,
      tMaxC: r1(d.tMax),
      tMinC: r1(d.tMin),
      rainMm: r1(d.rain),
      windKmh: r1(d.wind * 3.6),
      ...(d.gust ? { gustKmh: r1(d.gust * 3.6) } : {}),
      ...(d.symbol ? { symbol: d.symbol } : {}),
    }));
}

/** The first 24 hourly steps (MET gives hourly steps for about 2.5 days, then 6-hourly). */
export const HOURS_KEPT = 24;

export function summarizeHours(f: MetForecast, max = HOURS_KEPT): HourSummary[] {
  const out: HourSummary[] = [];
  for (const e of f.properties.timeseries) {
    if (out.length >= max) break;
    const d = e.data.instant.details;
    if (!e.data.next_1_hours || typeof d.air_temperature !== 'number') continue;
    const sym = e.data.next_1_hours.summary?.symbol_code;
    out.push({
      at: new Date(e.time).toISOString(),
      tempC: r1(d.air_temperature),
      windKph: r1((d.wind_speed ?? 0) * 3.6),
      humidityPct: Math.round(Math.min(100, Math.max(0, d.relative_humidity ?? 0))),
      rainMm: r1(e.data.next_1_hours.details?.precipitation_amount ?? 0),
      ...(sym ? { symbol: baseSymbol(sym) } : {}),
    });
  }
  return out;
}

/** MET symbol → the four skies the app draws (night is chosen on the phone by the clock). */
export function skyOf(symbol: string | undefined, rainMm = 0): WeatherNow['sky'] {
  const s = symbol ?? '';
  if (/thunder/.test(s)) return 'storm';
  if (/rain|sleet|snow/.test(s) || rainMm >= 0.5) return 'rain';
  if (/^cloudy|fog/.test(s)) return 'cloudy';
  return 'sunny';
}

/** Hours ahead used for the rain chance: the share of them with rain forecast. */
export const RAIN_CHANCE_HOURS = 6;

/**
 * Weather "now" for Home: the latest hour that has started (else the first one). MET's free feed
 * has no rain probability, so the chance is the share of the next 6 hours with ≥ 0.1 mm forecast.
 */
export function weatherNowFrom(hours: HourSummary[] | undefined, now: Date): WeatherNow | undefined {
  if (!hours?.length) return undefined;
  const t = now.getTime();
  let i = 0;
  for (let k = 0; k < hours.length; k++) if (Date.parse(hours[k]!.at) <= t) i = k;
  const h = hours[i]!;
  // A cell older than a day is not "now".
  if (Math.abs(Date.parse(h.at) - t) > 24 * 3600_000) return undefined;
  const ahead = hours.slice(i, i + RAIN_CHANCE_HOURS);
  const wet = ahead.filter((x) => x.rainMm >= 0.1).length;
  return {
    tempC: Math.round(h.tempC),
    windKph: Math.round(h.windKph),
    humidityPct: h.humidityPct,
    rainChancePct: Math.round((wet / ahead.length) * 100),
    sky: skyOf(h.symbol, h.rainMm),
  };
}

export type MetResult =
  | { status: 'ok'; days: DaySummary[]; hours: HourSummary[]; expires: Date; lastModified: string | null }
  | { status: 'not_modified'; expires: Date };

/** Fetches one point. `If-Modified-Since` makes an unchanged forecast a cheap 304. */
export async function fetchMetForecast(
  lat: number,
  lon: number,
  opts: { userAgent: string; ifModifiedSince?: string | null; fetchImpl?: typeof fetch; now?: Date },
): Promise<MetResult> {
  const f = opts.fetchImpl ?? fetch;
  const url = `${METNO_URL}?lat=${coord4(lat)}&lon=${coord4(lon)}`;
  const headers: Record<string, string> = { 'user-agent': opts.userAgent, accept: 'application/json' };
  if (opts.ifModifiedSince) headers['if-modified-since'] = opts.ifModifiedSince;
  const res = await f(url, { headers });
  const now = opts.now ?? new Date();
  // MET sets Expires; never ask again sooner than 30 minutes even if it is missing.
  const exp = Date.parse(res.headers.get('expires') ?? '');
  const expires = new Date(Math.max(Number.isFinite(exp) ? exp : 0, now.getTime() + 30 * 60_000));
  if (res.status === 304) return { status: 'not_modified', expires };
  if (!res.ok) throw new Error(`MET Norway ${res.status}`);
  const body = (await res.json()) as MetForecast;
  return { status: 'ok', days: summarizeMet(body), hours: summarizeHours(body), expires, lastModified: res.headers.get('last-modified') };
}
