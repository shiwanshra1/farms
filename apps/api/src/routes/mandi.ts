import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { CROP_COMMODITIES, addDaysIso, mandiTrend, median, monthMinus } from '@anvaddya/server';
import {
  lgdCode,
  mandiCompareRes,
  mandiForecastRes,
  mandiLatestRes,
  mandiMarketsRes,
  type MandiCompareRes,
  type MandiForecastRes,
  type MandiLatestRes,
  type MandiMarketsRes,
} from '@anvaddya/shared';
import { cachedForecast } from '../mandi/forecastData';
import { AGMARK_DISTRICTS } from '../mandi/districtMap';
import { latestMsp, readBundle } from '../content/bundle';
import { topUpDistrict } from '../mandi/live';
import type { MonthEntry } from '../mandi/series';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { auditSafe } from '../lib/audit';
import { istToday, runMandiImport } from '../jobs/mandiImport';

/**
 * Mandi routes (B9, TRD §9). PROPOSED for packages/shared/src/api.ts (founder-gated): the query
 * and response schemas below. `commodity` is our crop id; the Agmarknet names come from
 * CROP_COMMODITIES.
 */
export const mandiQuery = z.object({ district: z.string().min(1).max(64), commodity: z.string().min(1).max(32) });
export const mandiTrendQuery = z.object({ market: z.string().min(1).max(120), commodity: z.string().min(1).max(32) });
export const mandiPrice = z.object({
  market: z.string(),
  date: z.string(),
  min: z.number().int().nullable(),
  max: z.number().int().nullable(),
  modal: z.number().int(),
  varieties: z.number().int(),
});
export const mandiRes = z.object({ district: z.string(), commodity: z.string(), markets: z.array(mandiPrice) });
export type MandiRes = z.infer<typeof mandiRes>;

/** Nearest mandis shown on F31 (PRD: "the 3 nearest mandis by district mapping"). */
const MARKETS_SHOWN = 3;

const names = (cropId: string) => {
  const list = CROP_COMMODITIES[cropId];
  if (!list) throw new ApiError(400, 'unknown_commodity', 'Unknown crop.');
  return list;
};
/** 1.1 routes take an LGD district code or one of our content district ids (profiles made before U6). */
const lgdDistrict = z
  .string()
  .min(1)
  .max(64)
  .transform((d, ctx) => {
    const code = lgdCode.safeParse(d).success ? d : AGMARK_DISTRICTS.content[d];
    if (!code) {
      ctx.addIssue({ code: 'custom', message: 'Unknown district.' });
      return z.NEVER;
    }
    return code;
  });
/** 1.1 routes take our crop id or any exact Agmarknet commodity name (onion, tomato, …). */
const commodityNames = (x: string) => CROP_COMMODITIES[x] ?? [x];
const CROP_OF = new Map(Object.entries(CROP_COMMODITIES).flatMap(([id, ns]) => ns.map((n) => [n, id] as const)));
/** Our crop id for an Agmarknet name, if it is one of our crops. */
export const cropIdOf = (agmarknet: string) => CROP_OF.get(agmarknet);
const qs = (n: number) => Array.from({ length: n }, () => '?').join(', ');
const parseQuery = <T extends z.ZodType>(schema: T, q: Record<string, string | undefined>): z.infer<T> => {
  const r = schema.safeParse(q);
  if (!r.success) throw new ApiError(400, 'invalid_query', 'Check the query parameters.');
  return r.data;
};

interface PriceRow {
  market: string;
  date: string;
  min: number | null;
  max: number | null;
  modal: number;
}

export const mandi = new Hono<AppEnv>();

export const mandiMarketsQuery = z.object({ district: lgdDistrict });
export const mandiLatestQuery = z.object({ district: lgdDistrict, market: z.string().min(1).max(120).optional() });

/** Mandis that reported in the last 30 days (UX 1.1 §5.4 chips), most recent first. */
async function marketsOf(db: D1Database, district: string) {
  return (
    await db
      .prepare('SELECT market, last_seen AS lastSeen FROM mandi_markets WHERE district_lgd = ? AND last_seen >= ? ORDER BY last_seen DESC, market')
      .bind(district, addDaysIso(istToday(), -30))
      .all<{ market: string; lastSeen: string }>()
  ).results;
}

/**
 * UX 1.1 §5.4: every commodity at one mandi (default: the district's latest-reporting one), its
 * latest day (within 30 days) and the change in modal price over 14 days. Varieties are averaged
 * per day in SQL so the Worker handles one row per commodity-day. D1: 2 queries.
 */
async function latestAtMarket(c: Context<AppEnv>) {
  const q = parseQuery(mandiLatestQuery, c.req.query());
  await topUpDistrict(c.env, q.district);
  const market = q.market ?? (await marketsOf(c.env.DB, q.district))[0]?.market;
  if (!market) return c.json({ districtLgd: q.district, prices: [] } satisfies MandiLatestRes);
  const rows = (
    await c.env.DB.prepare(
      'SELECT commodity, date, MIN(min) AS min, MAX(max) AS max, CAST(ROUND(AVG(modal)) AS INTEGER) AS modal FROM mandi_prices WHERE market = ? AND district_lgd = ? AND date >= ? GROUP BY commodity, date ORDER BY commodity, date DESC',
    )
      .bind(market, q.district, addDaysIso(istToday(), -45))
      .all<{ commodity: string; date: string; min: number | null; max: number | null; modal: number }>()
  ).results;
  const by = new Map<string, typeof rows>();
  for (const r of rows) (by.get(r.commodity) ?? by.set(r.commodity, []).get(r.commodity)!).push(r);
  const since = addDaysIso(istToday(), -30);
  const prices: MandiLatestRes['prices'] = [];
  for (const [commodity, rs] of by) {
    const last = rs[0]!;
    if (last.date < since) continue;
    const past = rs.find((r) => r.date <= addDaysIso(last.date, -14) && r.date >= addDaysIso(last.date, -28));
    const id = cropIdOf(commodity);
    prices.push({
      market,
      commodity,
      ...(id ? { commodityId: id } : {}),
      date: last.date,
      min: last.min ?? last.modal,
      max: last.max ?? last.modal,
      modal: last.modal,
      ...(past && past.modal > 0 ? { change14dPct: Math.round(((last.modal - past.modal) / past.modal) * 1000) / 10 } : {}),
    });
  }
  prices.sort((a, b) => b.date.localeCompare(a.date) || a.commodity.localeCompare(b.commodity));
  return c.json(mandiLatestRes.parse({ districtLgd: q.district, market, prices }) satisfies MandiLatestRes);
}

/** UX 1.1 §5.4: the district's mandi chips. D1: 1 query. 0 Firestore reads. */
mandi.get('/markets', requireAuth, async (c) => {
  const q = parseQuery(mandiMarketsQuery, c.req.query());
  await topUpDistrict(c.env, q.district);
  return c.json(mandiMarketsRes.parse({ districtLgd: q.district, markets: await marketsOf(c.env.DB, q.district) }) satisfies MandiMarketsRes);
});

/** F31: latest prices for a crop at the district's mandis. D1: 2 queries. */
mandi.get('/', requireAuth, async (c) => {
  if (!c.req.query('commodity')) return latestAtMarket(c);
  const q = parseQuery(mandiQuery, c.req.query());
  const commodities = names(q.commodity);
  // An LGD district code (place search, UX 1.1 §6) or one of our content district ids (B9).
  const markets = (
    lgdCode.safeParse(q.district).success
      ? await c.env.DB.prepare('SELECT market FROM mandi_markets WHERE district_lgd = ? AND last_seen >= ?')
          .bind(q.district, addDaysIso(istToday(), -30))
          .all<{ market: string }>()
      : await c.env.DB.prepare('SELECT market FROM mandi_map WHERE district_id = ?').bind(q.district).all<{ market: string }>()
  ).results.map((r) => r.market);
  if (!markets.length || !commodities.length) return c.json({ district: q.district, commodity: q.commodity, markets: [] } satisfies MandiRes);
  const since = monthMinus(istToday(), 1) + '-01';
  const rows = (
    await c.env.DB.prepare(
      `SELECT market, date, min, max, modal FROM mandi_prices WHERE market IN (${qs(markets.length)}) AND commodity IN (${qs(commodities.length)}) AND date >= ? ORDER BY date DESC`,
    )
      .bind(...markets, ...commodities, since)
      .all<PriceRow>()
  ).results;
  const latest = new Map<string, PriceRow[]>();
  for (const r of rows) {
    const have = latest.get(r.market);
    if (!have) latest.set(r.market, [r]);
    else if (have[0]!.date === r.date) have.push(r);
  }
  const out = [...latest.values()]
    .map((rs) => {
      const mins = rs.map((r) => r.min).filter((n): n is number => n !== null);
      const maxs = rs.map((r) => r.max).filter((n): n is number => n !== null);
      return {
        market: rs[0]!.market,
        date: rs[0]!.date,
        min: mins.length ? Math.min(...mins) : null,
        max: maxs.length ? Math.max(...maxs) : null,
        modal: median(rs.map((r) => r.modal))!,
        varieties: rs.length,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.varieties - a.varieties || a.market.localeCompare(b.market))
    .slice(0, MARKETS_SHOWN);
  return c.json({ district: q.district, commodity: q.commodity, markets: out } satisfies MandiRes);
});

/** F32: monthly medians for up to 36 months, the same-month expected range and the recent direction. D1: 1 query. */
mandi.get('/trend', requireAuth, async (c) => {
  const q = parseQuery(mandiTrendQuery, c.req.query());
  const commodities = names(q.commodity);
  const today = istToday();
  const rows = commodities.length
    ? (
        await c.env.DB.prepare(
          `SELECT date, modal FROM mandi_prices WHERE market = ? AND commodity IN (${qs(commodities.length)}) AND date >= ? ORDER BY date`,
        )
          .bind(q.market, ...commodities, monthMinus(today, 36) + '-01')
          .all<{ date: string; modal: number }>()
      ).results
    : [];
  // One point per day: the median across varieties.
  const byDay = new Map<string, number[]>();
  for (const r of rows) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r.modal]);
  const points = [...byDay].map(([date, xs]) => ({ date, modal: median(xs)! }));
  // Older months come from mandi_series once daily rows are pruned (UX 1.1 §8.1). D1: 1 more query.
  const series = commodities.length
    ? (
        await c.env.DB.prepare(`SELECT months FROM mandi_series WHERE market = ? AND commodity IN (${qs(commodities.length)})`)
          .bind(q.market, ...commodities)
          .all<{ months: string }>()
      ).results
    : [];
  const byMonth = new Map<string, { medians: number[]; days: number }>();
  for (const s of series) {
    for (const [month, med, , , days] of JSON.parse(s.months) as MonthEntry[]) {
      const m = byMonth.get(month) ?? byMonth.set(month, { medians: [], days: 0 }).get(month)!;
      m.medians.push(med);
      m.days += days;
    }
  }
  const months = [...byMonth].map(([month, m]) => ({ month, median: median(m.medians)!, days: m.days }));
  return c.json({ market: q.market, commodity: q.commodity, ...mandiTrend(points, today, months) });
});

export const mandiForecastQuery = z.object({
  district: lgdDistrict,
  commodity: z.string().min(1).max(32),
  market: z.string().min(1).max(120).optional(),
  granularity: z.enum(['month', 'day']).default('month'),
});

/**
 * UX 1.1 §9: history + forecast band for a crop at a district (or one of its markets). Reads: 1 KV
 * (cache) on a hit; on a miss 1–3 D1 queries, 1 KV read of the write counter, ≤ 2 KV writes (capped
 * daily), plus 1 KV read of the content bundle for the MSP. 0 Firestore reads.
 */
mandi.get('/forecast', requireAuth, async (c) => {
  const q = parseQuery(mandiForecastQuery, c.req.query());
  const commodities = commodityNames(q.commodity);
  const base = await cachedForecast(c.env, q, commodities, istToday());
  const msp = latestMsp(await readBundle(c.env), cropIdOf(commodities[0]!) ?? q.commodity);
  return c.json(mandiForecastRes.parse({ ...base, ...(msp ? { mspRsPerQtl: msp } : {}) }) satisfies MandiForecastRes);
});

export const mandiCompareQuery = z.object({ district: lgdDistrict, commodity: z.string().min(1).max(32) });

interface LatestRow {
  market: string;
  district_lgd: string;
  commodity: string;
  date: string;
  min: number | null;
  max: number | null;
  modal: number;
}

/** One price per market: its latest day, median across varieties. */
function latestPerMarket(rows: LatestRow[], commodityId: string): (MandiCompareRes['district'][number] & { districtLgd: string })[] {
  const by = new Map<string, LatestRow[]>();
  for (const r of rows) {
    const have = by.get(r.market);
    if (!have || have[0]!.date < r.date) by.set(r.market, [r]);
    else if (have[0]!.date === r.date) have.push(r);
  }
  return [...by.values()].map((rs) => {
    const modal = median(rs.map((r) => r.modal))!;
    const mins = rs.map((r) => r.min).filter((n): n is number => n !== null);
    const maxs = rs.map((r) => r.max).filter((n): n is number => n !== null);
    return {
      market: rs[0]!.market,
      districtLgd: rs[0]!.district_lgd,
      commodity: rs[0]!.commodity,
      commodityId,
      date: rs[0]!.date,
      min: mins.length ? Math.min(...mins) : modal,
      max: maxs.length ? Math.max(...maxs) : modal,
      modal,
    };
  });
}

/**
 * UX 1.1 §5.5: the district's markets and the 3 best-paying markets elsewhere in the state, last 7
 * days. D1: 2 queries. 0 Firestore reads.
 */
mandi.get('/compare', requireAuth, async (c) => {
  const q = parseQuery(mandiCompareQuery, c.req.query());
  await topUpDistrict(c.env, q.district);
  const commodities = commodityNames(q.commodity);
  const since = addDaysIso(istToday(), -7);
  const cols = 'SELECT market, district_lgd, commodity, date, min, max, modal FROM mandi_prices';
  const district = (
    await c.env.DB.prepare(`${cols} WHERE district_lgd = ? AND commodity IN (${qs(commodities.length)}) AND date >= ?`)
      .bind(q.district, ...commodities, since)
      .all<LatestRow>()
  ).results;
  const state = (
    await c.env.DB.prepare(
      `${cols} WHERE state_lgd = (SELECT state_lgd FROM mandi_markets WHERE district_lgd = ? LIMIT 1) AND district_lgd != ? AND commodity IN (${qs(commodities.length)}) AND date >= ?`,
    )
      .bind(q.district, q.district, ...commodities, since)
      .all<LatestRow>()
  ).results;
  const res: MandiCompareRes = {
    commodity: q.commodity,
    district: latestPerMarket(district, cropIdOf(commodities[0]!) ?? q.commodity)
      .sort((a, b) => b.modal - a.modal)
      .map(({ districtLgd: _d, ...p }) => p),
    stateTop: latestPerMarket(state, cropIdOf(commodities[0]!) ?? q.commodity)
      .sort((a, b) => b.modal - a.modal)
      .slice(0, 3),
  };
  return c.json(mandiCompareRes.parse(res));
});

/** C20 "Re-run import" (admin): the same job the cron runs. */
mandi.post('/import', requireAuth, requireAdmin, async (c) => {
  await auditSafe(c.env, c.get('user').uid, 'run_mandi_import', 'job');
  return c.json(await runMandiImport(c.env, { start: true }));
});
