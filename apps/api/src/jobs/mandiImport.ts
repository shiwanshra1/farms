import { AGMARKNET_CURRENT, addDaysIso, fetchAgmarknet, type MandiRow } from '@anvaddya/server';
import type { Env } from '../env';
import { ApiError } from '../lib/errors';
import { contentIdForLgd, lgdForAgmark, type AgmarkDistrictMap, AGMARK_DISTRICTS } from '../mandi/districtMap';
import { rollUp, SERIES_UPSERT } from '../mandi/series';
import { d1Remaining, recordD1Writes, rowsWritten } from '../lib/d1Budget';
import { isPilotDataDistrict, PILOT_DATA_DISTRICTS } from '../pilot';

/**
 * `mandiImport` (UX 1.1 §8.1, §18): all-India daily prices (dataset 1, ~9k rows) fetched, but only
 * rows of pilot districts (D14, `src/pilot.ts`) saved into D1, then the
 * monthly roll-up into `mandi_series`, then pruning daily rows older than 120 days. Workers Free
 * allows 50 subrequests and ~10 ms CPU per invocation, so the work is cut into slices: the daily cron
 * starts it, and the `*\/10` cron continues it while the KV cursor says it is not done.
 * Public market data only: nothing personal is read or stored.
 */
export const MANDI_CURSOR_KEY = 'mandi:cursor';
/** Set by the backfill once 5-year history is in `mandi_series`; until then old rows are kept. */
export const MANDI_HISTORY_READY_KEY = 'mandi:history:v1';
export const MANDI_IMPORT = {
  pageSize: 1000,
  /** Pages fetched per invocation (≤ 40 subrequests with the D1 calls). */
  pagesPerRun: 4,
  /** Hard stop: dataset 1 has ~10 pages. */
  maxPages: 30,
  /** Districts rolled up per invocation. */
  rollupDistrictsPerRun: 30,
  keepDays: 120,
  pruneChunk: 5000,
  /**
   * Failed ticks before a phase gives up: 24 × 10 min ≈ 4 h. data.gov.in outages (HTTP 521) often
   * last an hour, and 3 tries in 20 minutes lost the whole day on 14 Dec 2026.
   */
  maxFailures: 24,
} as const;

export interface MandiCursor {
  date: string;
  phase: 'import' | 'rollup' | 'prune' | 'done';
  page: number;
  rows: number;
  matched: number;
  /** Districts and months touched by this run's rows. */
  districts: string[];
  months: string[];
  rolled: number;
  pruned: number;
  /** Agmarknet "State|District" pairs without an LGD match, with row counts (top 50). */
  unmatched: Record<string, number>;
  failures: string[];
  startedAt: string;
  /** Set when a continue tick re-opened today's run after the import gave up (once a day). */
  resumed?: boolean;
  /** Rows not saved because their district is not a pilot data district (D14). */
  skipped?: number;
  /** Rows D1 reported as written by this run. */
  written?: number;
  /** Set when the run stopped because today's D1 write budget was used up. */
  budgetStop?: boolean;
}

export interface MandiImportResult extends MandiCursor {
  /** Share of this run's rows that got an LGD district (target ≥ 95%). */
  matchedPct: number;
}

/** A fresh run cursor (also the scratch cursor the live top-up saves through). */
export const newCursor = (today: string): MandiCursor => ({
  date: today,
  phase: 'import',
  page: 0,
  rows: 0,
  matched: 0,
  districts: [],
  months: [],
  rolled: 0,
  pruned: 0,
  unmatched: {},
  failures: [],
  startedAt: new Date().toISOString(),
});

export const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

const result = (c: MandiCursor): MandiImportResult => ({ ...c, matchedPct: c.rows ? Math.round((c.matched / c.rows) * 1000) / 10 : 0 });

/**
 * Saves the rows of pilot data districts (others are counted in `skipped`, unmatched ones in
 * `unmatched`) and records the rows D1 wrote against today's budget. Returns rows written.
 */
export async function save(
  env: Env,
  rows: MandiRow[],
  cur: MandiCursor,
  map: AgmarkDistrictMap,
  allow: ReadonlySet<string> = PILOT_DATA_DISTRICTS,
): Promise<number> {
  const stmts: D1PreparedStatement[] = [];
  const price = env.DB.prepare(
    'INSERT OR REPLACE INTO mandi_prices (date, state, district, market, commodity, variety, min, max, modal, state_lgd, district_lgd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const markets = new Map<string, { s: string; d: string; date: string }>();
  const districts = new Set(cur.districts);
  const months = new Set(cur.months);
  for (const r of rows) {
    const lgd = lgdForAgmark(r.state, r.district, map);
    cur.rows++;
    if (!lgd) {
      const k = `${r.state}|${r.district}`;
      cur.unmatched[k] = (cur.unmatched[k] ?? 0) + 1;
      continue;
    }
    cur.matched++;
    if (!isPilotDataDistrict(lgd[1], allow)) {
      cur.skipped = (cur.skipped ?? 0) + 1;
      continue;
    }
    stmts.push(price.bind(r.date, r.state, r.district, r.market, r.commodity, r.variety, r.min, r.max, r.modal, lgd[0], lgd[1]));
    districts.add(lgd[1]);
    months.add(r.date.slice(0, 7));
    const m = markets.get(r.market);
    if (!m || m.date < r.date) markets.set(r.market, { s: lgd[0], d: lgd[1], date: r.date });
  }
  const mk = env.DB.prepare(
    `INSERT INTO mandi_markets (market, district_lgd, state_lgd, last_seen) VALUES (?, ?, ?, ?)
     ON CONFLICT (market) DO UPDATE SET district_lgd = excluded.district_lgd, state_lgd = excluded.state_lgd,
       last_seen = max(mandi_markets.last_seen, excluded.last_seen)`,
  );
  // Launch districts keep the B9 market → content-district map that F31 reads by content id.
  const legacy = env.DB.prepare('INSERT OR REPLACE INTO mandi_map (market, district_id) VALUES (?, ?)');
  for (const [market, m] of markets) {
    stmts.push(mk.bind(market, m.d, m.s, m.date));
    const contentId = contentIdForLgd(m.d, map);
    if (contentId) stmts.push(legacy.bind(market, contentId));
  }
  let written = 0;
  for (let i = 0; i < stmts.length; i += 50) written += rowsWritten(await env.DB.batch(stmts.slice(i, i + 50)));
  await recordD1Writes(env, written);
  cur.written = (cur.written ?? 0) + written;
  cur.districts = [...districts].sort();
  cur.months = [...months].sort();
  // Keep the cursor small: only the 50 biggest unmatched pairs.
  cur.unmatched = Object.fromEntries(Object.entries(cur.unmatched).sort((a, b) => b[1] - a[1]).slice(0, 50));
  return written;
}

async function importSlice(
  env: Env,
  cur: MandiCursor,
  key: string,
  fetchImpl: typeof fetch | undefined,
  pages: number,
  map: AgmarkDistrictMap,
  allow: ReadonlySet<string>,
) {
  for (let n = 0; n < pages && cur.phase === 'import'; n++) {
    const { rows, count } = await fetchAgmarknet(key, { resource: AGMARKNET_CURRENT, filters: {}, limit: MANDI_IMPORT.pageSize, offset: cur.page * MANDI_IMPORT.pageSize }, fetchImpl);
    await save(env, rows, cur, map, allow);
    cur.page++;
    if (count < MANDI_IMPORT.pageSize || cur.page >= MANDI_IMPORT.maxPages) cur.phase = 'rollup';
  }
}

async function rollupSlice(env: Env, cur: MandiCursor, today: string) {
  const chunk = cur.districts.slice(cur.rolled, cur.rolled + MANDI_IMPORT.rollupDistrictsPerRun);
  if (chunk.length && cur.months.length) {
    const from = `${cur.months[0]}-01`;
    const obs = (
      await env.DB.prepare(
        `SELECT district_lgd AS district, market, commodity, date, modal FROM mandi_prices
         WHERE district_lgd IN (${chunk.map(() => '?').join(', ')}) AND date >= ? AND date <= ? AND modal IS NOT NULL`,
      )
        .bind(...chunk, from, today)
        .all<{ district: string; market: string; commodity: string; date: string; modal: number }>()
    ).results;
    const ups = rollUp(obs, new Set(cur.months));
    const stmt = env.DB.prepare(SERIES_UPSERT);
    const stmts = ups.map((u) => stmt.bind(u.district, u.market, u.commodity, JSON.stringify(u.months), today));
    let written = 0;
    for (let i = 0; i < stmts.length; i += 50) written += rowsWritten(await env.DB.batch(stmts.slice(i, i + 50)));
    await recordD1Writes(env, written);
    cur.written = (cur.written ?? 0) + written;
  }
  cur.rolled += chunk.length;
  if (cur.rolled >= cur.districts.length) cur.phase = 'prune';
}

async function pruneSlice(env: Env, cur: MandiCursor, today: string) {
  // Old daily rows go only once their months are in mandi_series (the backfill sets this flag).
  if (!(await env.KV.get(MANDI_HISTORY_READY_KEY))) {
    cur.phase = 'done';
    return;
  }
  const r = await env.DB.prepare('DELETE FROM mandi_prices WHERE rowid IN (SELECT rowid FROM mandi_prices WHERE date < ? LIMIT ?)')
    .bind(addDaysIso(today, -MANDI_IMPORT.keepDays), MANDI_IMPORT.pruneChunk)
    .run();
  const n = Number(r.meta?.changes ?? 0);
  await recordD1Writes(env, rowsWritten(r));
  cur.pruned += n;
  if (n < MANDI_IMPORT.pruneChunk) cur.phase = 'done';
}

/**
 * One slice of today's run. `start: true` (daily cron, admin re-run) begins a new run; otherwise it
 * continues the stored one and does nothing when there is none or it is done. Returns the cursor
 * (null when there was nothing to do).
 */
export async function runMandiImport(
  env: Env,
  opts: { start?: boolean; today?: string; fetchImpl?: typeof fetch; pagesPerRun?: number; map?: AgmarkDistrictMap; allow?: ReadonlySet<string> } = {},
): Promise<MandiImportResult | null> {
  const key = env.DATA_GOV_IN_API_KEY;
  if (!key) throw new ApiError(503, 'mandi_key_missing', 'The data.gov.in API key is not set.');
  const today = opts.today ?? istToday();
  const map = opts.map ?? AGMARK_DISTRICTS;
  let cur = JSON.parse((await env.KV.get(MANDI_CURSOR_KEY)) ?? 'null') as MandiCursor | null;
  if (opts.start) {
    cur = newCursor(today);
  }
  // Today's run gave up while importing (an old cursor from before maxFailures): resume it once
  // from the page it reached instead of losing the day.
  if (!opts.start && cur?.phase === 'done' && cur.date === today && !cur.resumed && cur.failures.some((f) => f.startsWith('import@'))) {
    cur = { ...cur, phase: 'import', failures: [], resumed: true };
  }
  if (!cur || cur.phase === 'done') return null;

  try {
    if ((await d1Remaining(env)) === 0) {
      // Today's D1 write budget is used up: stop here; tomorrow's run starts fresh.
      cur.budgetStop = true;
      cur.phase = 'done';
    } else if (cur.phase === 'import') await importSlice(env, cur, key, opts.fetchImpl, opts.pagesPerRun ?? MANDI_IMPORT.pagesPerRun, map, opts.allow ?? PILOT_DATA_DISTRICTS);
    else if (cur.phase === 'rollup') await rollupSlice(env, cur, cur.date);
    else if (cur.phase === 'prune') await pruneSlice(env, cur, cur.date);
  } catch (e) {
    // Keep the cursor where it is; the next tick retries. After maxFailures an import keeps the
    // pages it has and moves on to the rollup, so those prices still reach the app; other phases end.
    cur.failures.push(`${cur.phase}@${cur.page}: ${e instanceof Error ? e.message : 'error'}`.slice(0, 200));
    if (cur.failures.length >= MANDI_IMPORT.maxFailures) cur.phase = cur.phase === 'import' ? 'rollup' : 'done';
  }
  await env.KV.put(MANDI_CURSOR_KEY, JSON.stringify(cur), { expirationTtl: 3 * 86_400 });
  if (cur.phase === 'done') {
    const { districts: _d, months: _m, ...notes } = result(cur);
    await env.DB.prepare('INSERT OR REPLACE INTO job_runs (job, started_at, finished_at, ok, notes) VALUES (?, ?, ?, ?, ?)')
      .bind('mandiImport', cur.startedAt, new Date().toISOString(), cur.failures.length ? 0 : 1, JSON.stringify({ ...notes, districts: _d.length }))
      .run();
  }
  return result(cur);
}
