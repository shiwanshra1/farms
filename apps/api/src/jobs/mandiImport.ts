import {
  AGMARKNET_CURRENT,
  AGMARKNET_HISTORY,
  CROP_COMMODITIES,
  STATE_NAMES,
  addDaysIso,
  fetchAgmarknet,
  type MandiRow,
} from '@anvaddya/server';
import type { Env } from '../env';
import { CONTENT_BUNDLE_KEY, fullBundle } from '../content/bundle';
import { ApiError } from '../lib/errors';

/** KV: the district|crop pairs whose 3-year history is already in D1. */
export const BACKFILL_KEY = 'mandi:backfill:v1';
export const MANDI_IMPORT = {
  /** History pairs per run: Workers Free allows 50 subrequests and little CPU per invocation. */
  backfillPairs: 2,
  pageSize: 500,
  /** About 8 months a page for a busy market: 6 pages cover 3 years. 2 pairs × ≤3 names × 6 + 3 districts < 50. */
  maxPagesPerCommodity: 6,
  historyDays: 3 * 366 + 31,
} as const;

export interface MandiImportResult {
  date: string;
  districts: number;
  rows: number;
  markets: number;
  backfilled: string[];
  backfillRows: number;
  failures: string[];
}

export const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function save(env: Env, rows: MandiRow[], districtId: string): Promise<Set<string>> {
  const markets = new Set<string>();
  const stmts: D1PreparedStatement[] = [];
  const price = env.DB.prepare(
    'INSERT OR REPLACE INTO mandi_prices (date, state, district, market, commodity, variety, min, max, modal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const r of rows) {
    markets.add(r.market);
    stmts.push(price.bind(r.date, r.state, r.district, r.market, r.commodity, r.variety, r.min, r.max, r.modal));
  }
  const map = env.DB.prepare('INSERT OR REPLACE INTO mandi_map (market, district_id) VALUES (?, ?)');
  for (const m of markets) stmts.push(map.bind(m, districtId));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return markets;
}

/**
 * `mandiImport` (TRD §10, daily 18:30 IST): today's Agmarknet prices for every launch district
 * (the districts in the content bundle) into D1, the market → district map, and a little of the
 * 3-year history each run until every district × crop pair is loaded. Prices are public data:
 * nothing personal is read or stored.
 */
export async function runMandiImport(
  env: Env,
  opts: { today?: string; fetchImpl?: typeof fetch; backfillPairs?: number } = {},
): Promise<MandiImportResult> {
  const key = env.DATA_GOV_IN_API_KEY;
  if (!key) throw new ApiError(503, 'mandi_key_missing', 'The data.gov.in API key is not set.');
  const raw = await env.KV.get(CONTENT_BUNDLE_KEY);
  if (!raw) throw new ApiError(503, 'content_unavailable', 'No content bundle has been published yet.');
  const bundle = fullBundle.parse(JSON.parse(raw));
  const today = opts.today ?? istToday();
  const started = new Date().toISOString();
  const result: MandiImportResult = { date: today, districts: 0, rows: 0, markets: 0, backfilled: [], backfillRows: 0, failures: [] };

  const districts = bundle.districts.filter((d) => STATE_NAMES[d.stateId]);
  for (const d of districts) {
    try {
      const { rows } = await fetchAgmarknet(
        key,
        { resource: AGMARKNET_CURRENT, filters: { 'state.keyword': STATE_NAMES[d.stateId]!, district: d.name.en }, limit: MANDI_IMPORT.pageSize },
        opts.fetchImpl,
      );
      const markets = await save(env, rows, d.id);
      result.districts++;
      result.rows += rows.length;
      result.markets += markets.size;
    } catch (e) {
      result.failures.push(`${d.id}: ${e instanceof Error ? e.message : 'error'}`);
    }
  }

  // History, a few pairs a run.
  const done = new Set<string>(JSON.parse((await env.KV.get(BACKFILL_KEY)) ?? '[]') as string[]);
  const cropIds = bundle.crops.map((c) => c.id).filter((id) => CROP_COMMODITIES[id]?.length);
  const todo = districts.flatMap((d) => cropIds.map((c) => ({ d, c, key: `${d.id}|${c}` }))).filter((p) => !done.has(p.key));
  const cutoff = addDaysIso(today, -MANDI_IMPORT.historyDays);
  for (const p of todo.slice(0, opts.backfillPairs ?? MANDI_IMPORT.backfillPairs)) {
    try {
      for (const commodity of CROP_COMMODITIES[p.c]!) {
        for (let page = 0; page < MANDI_IMPORT.maxPagesPerCommodity; page++) {
          const { rows, count } = await fetchAgmarknet(
            key,
            {
              resource: AGMARKNET_HISTORY,
              filters: { State: STATE_NAMES[p.d.stateId]!, District: p.d.name.en, Commodity: commodity },
              limit: MANDI_IMPORT.pageSize,
              offset: page * MANDI_IMPORT.pageSize,
              sortDesc: 'Arrival_Date',
            },
            opts.fetchImpl,
          );
          const keep = rows.filter((r) => r.date >= cutoff && r.date <= today);
          await save(env, keep, p.d.id);
          result.backfillRows += keep.length;
          if (count < MANDI_IMPORT.pageSize || keep.length < rows.length) break;
        }
      }
      done.add(p.key);
      result.backfilled.push(p.key);
    } catch (e) {
      result.failures.push(`${p.key}: ${e instanceof Error ? e.message : 'error'}`);
    }
  }
  if (result.backfilled.length) await env.KV.put(BACKFILL_KEY, JSON.stringify([...done]));

  await env.DB.prepare('INSERT OR REPLACE INTO job_runs (job, started_at, finished_at, ok, notes) VALUES (?, ?, ?, ?, ?)')
    .bind('mandiImport', started, new Date().toISOString(), result.failures.length ? 0 : 1, JSON.stringify(result))
    .run();
  return result;
}
