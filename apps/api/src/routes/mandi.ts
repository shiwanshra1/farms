import { Hono } from 'hono';
import { z } from 'zod';
import { CROP_COMMODITIES, addDaysIso, mandiTrend, median, monthMinus } from '@anvaddya/server';
import { lgdCode } from '@anvaddya/shared';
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

/** F31: latest prices for a crop at the district's mandis. D1: 2 queries. */
mandi.get('/', requireAuth, async (c) => {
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

/** C20 "Re-run import" (admin): the same job the cron runs. */
mandi.post('/import', requireAuth, requireAdmin, async (c) => {
  await auditSafe(c.env, c.get('user').uid, 'run_mandi_import', 'job');
  return c.json(await runMandiImport(c.env, { start: true }));
});
