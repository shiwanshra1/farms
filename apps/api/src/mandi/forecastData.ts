import { addDaysIso, median, seasonalNaiveTrend, shortTrend } from '@anvaddya/server';
import type { DailyPoint, MonthlyPoint, MandiForecastRes, PriceForecast } from '@anvaddya/shared';
import type { Env } from '../env';
import type { MonthEntry } from './series';

/**
 * UX 1.1 §9: the data behind GET /v1/mandi/forecast and the crop projection.
 * Monthly: one D1 read of `mandi_series` (market → district → state median, §9.1 step 8).
 * Daily: one D1 read of `mandi_prices` (last 90 days). Results are cached in KV for the day,
 * with a daily cap on cache writes so KV's 1,000 writes a day stay for the jobs that need them.
 */

export const FORECAST_CACHE = { prefix: 'fc:v1:', ttlSeconds: 36 * 3600, dailyWriteCap: 150 } as const;
export const MIN_YEARS_SHOWN = 3;
const qs = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/** Months of several series rows merged: per month the median of medians, days added up. */
export function mergeSeriesRows(rows: { months: string }[]): MonthlyPoint[] {
  const byMonth = new Map<string, { m: number[]; days: number }>();
  for (const r of rows) {
    for (const [month, med, , , days] of JSON.parse(r.months) as MonthEntry[]) {
      const e = byMonth.get(month) ?? byMonth.set(month, { m: [], days: 0 }).get(month)!;
      e.m.push(med);
      e.days += days;
    }
  }
  return [...byMonth]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, e]) => ({ month, median: median(e.m)!, days: e.days }));
}

export async function monthlySeries(
  env: Env,
  district: string,
  market: string | undefined,
  commodities: string[],
): Promise<{ basis: PriceForecast['basis']; points: MonthlyPoint[] }> {
  const read = async (sql: string, ...args: string[]) => mergeSeriesRows((await env.DB.prepare(sql).bind(...args).all<{ months: string }>()).results);
  const c = qs(commodities.length);
  if (market) {
    const points = await read(`SELECT months FROM mandi_series WHERE district_lgd = ? AND market = ? AND commodity IN (${c})`, district, market, ...commodities);
    if (points.length >= 12) return { basis: 'market', points };
  }
  const points = await read(`SELECT months FROM mandi_series WHERE district_lgd = ? AND market = '' AND commodity IN (${c})`, district, ...commodities);
  if (points.length >= 12) return { basis: 'district', points };
  const state = await read(
    `SELECT months FROM mandi_series WHERE market = '' AND commodity IN (${c}) AND district_lgd IN (SELECT DISTINCT district_lgd FROM mandi_markets WHERE state_lgd = (SELECT state_lgd FROM mandi_markets WHERE district_lgd = ? LIMIT 1))`,
    ...commodities,
    district,
  );
  return { basis: 'state', points: state };
}

export async function dailySeries(env: Env, district: string, market: string | undefined, commodities: string[], today: string): Promise<DailyPoint[]> {
  const since = addDaysIso(today, -90);
  const rows = (
    await env.DB.prepare(
      `SELECT date, modal FROM mandi_prices WHERE ${market ? 'market = ?' : 'district_lgd = ?'} AND commodity IN (${qs(commodities.length)}) AND date >= ? ORDER BY date`,
    )
      .bind(market ?? district, ...commodities, since)
      .all<{ date: string; modal: number }>()
  ).results;
  const byDay = new Map<string, number[]>();
  for (const r of rows) (byDay.get(r.date) ?? byDay.set(r.date, []).get(r.date)!).push(r.modal);
  return [...byDay].map(([date, xs]) => ({ date, modal: median(xs)! }));
}

export interface ForecastQuery {
  district: string;
  commodity: string;
  market?: string;
  granularity: 'month' | 'day';
}

/** The forecast and its history, uncached. No forecast with fewer than 3 years of monthly data. */
export async function buildForecast(env: Env, q: ForecastQuery, commodities: string[], today: string): Promise<Omit<MandiForecastRes, 'mspRsPerQtl'>> {
  if (q.granularity === 'day') {
    const days = await dailySeries(env, q.district, q.market, commodities, today);
    const f = shortTrend.forecast(days, {
      commodity: q.commodity,
      districtLgd: q.district,
      ...(q.market ? { market: q.market } : {}),
      basis: q.market ? 'market' : 'district',
      asOf: days.at(-1)?.date ?? today,
      horizon: 30,
    });
    return { forecast: f, history: days.map((d) => ({ period: d.date, price: d.modal })), source: 'agmarknet' };
  }
  const { basis, points } = await monthlySeries(env, q.district, q.market, commodities);
  let f = seasonalNaiveTrend.forecast(points, {
    commodity: q.commodity,
    districtLgd: q.district,
    ...(q.market && basis === 'market' ? { market: q.market } : {}),
    basis,
    asOf: points.at(-1)?.month ?? today.slice(0, 7),
    horizon: 6,
  });
  if (f && f.yearsUsed < MIN_YEARS_SHOWN) f = null;
  return { forecast: f, history: points.slice(-12).map((p) => ({ period: p.month, price: p.median })), source: 'agmarknet' };
}

/** KV cache for the day: 1 read on a hit; on a miss, 1 read of the counter and ≤ 2 writes while under the cap. */
export async function cachedForecast(env: Env, q: ForecastQuery, commodities: string[], today: string): Promise<Omit<MandiForecastRes, 'mspRsPerQtl'>> {
  const key = `${FORECAST_CACHE.prefix}${today}:${q.granularity}:${q.district}:${q.market ?? ''}:${q.commodity}`;
  const hit = await env.KV.get(key);
  if (hit) return JSON.parse(hit) as Omit<MandiForecastRes, 'mspRsPerQtl'>;
  const res = await buildForecast(env, q, commodities, today);
  const counterKey = `${FORECAST_CACHE.prefix}writes:${today}`;
  const written = Number((await env.KV.get(counterKey)) ?? 0);
  if (written < FORECAST_CACHE.dailyWriteCap) {
    await env.KV.put(key, JSON.stringify(res), { expirationTtl: FORECAST_CACHE.ttlSeconds });
    await env.KV.put(counterKey, String(written + 1), { expirationTtl: 2 * 86400 });
  }
  return res;
}

/** Median of the same calendar month over the last 3 years (projection fallback, §10). */
export function sameMonthMedian(points: MonthlyPoint[], month: string): number | undefined {
  const m = month.slice(5, 7);
  const y = Number(month.slice(0, 4));
  const xs = points.filter((p) => p.month.slice(5, 7) === m && Number(p.month.slice(0, 4)) >= y - 3 && p.days >= 3).map((p) => p.median);
  return xs.length ? median(xs)! : undefined;
}
