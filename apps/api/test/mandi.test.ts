import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as data from '@anvaddya/content';
import { AGMARKNET_CURRENT, JWKS_CACHE_KEY, monthMinus } from '@anvaddya/server';
import { D1_DAILY_WRITE_BUDGET, adminHealthRes, type MandiCompareRes, type MandiForecastRes, type MandiLatestRes, type MandiMarketsRes, type Role } from '@anvaddya/shared';
import { FORECAST_CACHE } from '../src/mandi/forecastData';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { buildBundle, CONTENT_BUNDLE_KEY, type ContentFiles } from '../src/content/bundle';
import { istToday, MANDI_HISTORY_READY_KEY, MANDI_IMPORT, runMandiImport } from '../src/jobs/mandiImport';
import type { AgmarkDistrictMap } from '../src/mandi/districtMap';
import { mergeMonths, SERIES_UPSERT } from '../src/mandi/series';
import { topUpDistrict } from '../src/mandi/live';
import { d1Remaining, istDate } from '../src/lib/d1Budget';
import { PILOT_DATA_DISTRICTS, PILOT_REGIONS } from '../src/pilot';

const PROJECT = 'demo-anvaddya-test';

// D1 is SQLite: run the real migrations in Node's SQLite (loaded dynamically; this package is typed for Workers).
interface Sqlite {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): unknown; get(...a: unknown[]): unknown; all(...a: unknown[]): unknown[] };
}
type NodeSqlite = { DatabaseSync: new (path: string) => Sqlite };
type NodeFs = { readdirSync(p: URL): string[]; readFileSync(p: URL, enc: 'utf8'): string };

async function d1(): Promise<D1Database & { raw: Sqlite }> {
  const { DatabaseSync } = (await import('node:sqlite' as string)) as NodeSqlite;
  const fs = (await import('node:fs' as string)) as NodeFs;
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    run: async () => ({ success: true, meta: db.prepare(sql).run(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ success: true, results: db.prepare(sql).all(...args) }),
  });
  type Stmt = ReturnType<typeof stmt>;
  // The double implements only what the code under test calls.
  return { raw: db, prepare: (sql: string) => stmt(sql), batch: async (l: Stmt[]) => Promise.all(l.map((s) => s.run())) } as unknown as D1Database & { raw: Sqlite };
}

// Routes may call data.gov.in live (mandi/live.ts). Tests never reach the network: by default the
// call fails, which is also the "data.gov.in is down" case, so existing answers must be unchanged.
let liveCalls: URL[] = [];
beforeEach(() => {
  liveCalls = [];
  vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => {
    liveCalls.push(new URL(String(input)));
    return new Response('down', { status: 521 });
  }) as typeof fetch);
});
afterEach(() => vi.unstubAllGlobals());

let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: JWK;
let bundleJson: string;
beforeAll(async () => {
  keys = await generateKeyPair('RS256', { extractable: true });
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const files = structuredClone({ ...data }) as unknown as ContentFiles;
  bundleJson = (await buildBundle(files, new Date('2026-12-12T10:00:00Z'))).json;
});

async function token(role?: Role) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(role ? { role } : {})
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://securetoken.google.com/${PROJECT}`)
    .setAudience(PROJECT)
    .setSubject('u-1')
    .setIssuedAt(now - 10)
    .setExpirationTime(now + 3600)
    .sign(keys.privateKey);
}

async function makeEnv(extra: Partial<Env> = {}) {
  const store = new Map<string, string>([
    [JWKS_CACHE_KEY, JSON.stringify({ keys: [jwk] })],
    [CONTENT_BUNDLE_KEY, bundleJson],
  ]);
  const KV = { store, get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => void store.set(k, v) };
  return { KV: KV as unknown as KVNamespace, DB: await d1(), FIREBASE_PROJECT_ID: PROJECT, DATA_GOV_IN_API_KEY: 'test-key', ...extra } satisfies Env;
}

const dmy = (iso: string) => iso.split('-').reverse().join('/');
const TODAY = istToday();
const daysAgo = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

const MAP: AgmarkDistrictMap = {
  version: 'test',
  map: { 'Uttar Pradesh|Ballia': ['9', '126'], 'Haryana|Karnal': ['6', '67'], 'Maharashtra|Nagpur': ['27', '484'] },
  overrides: {},
  content: { 'up-ballia': '126', 'hr-karnal': '67', 'mh-nagpur': '484' },
  unmatched: [],
};

/**
 * data.gov.in stand-in for dataset 1: 3 states × 3 pages of yesterday's prices (8,600 rows), plus
 * 100 rows from a district the map does not know. Ballia wheat: markets Ballia and Rasda.
 */
function fakeDataGov() {
  const calls: URL[] = [];
  const y = dmy(daysAgo(1));
  const records: Record<string, unknown>[] = [
    { state: 'Uttar Pradesh', district: 'Ballia', market: 'Ballia', commodity: 'Wheat', variety: 'Dara', arrival_date: y, min_price: 2700, max_price: 2900, modal_price: 2830 },
    { state: 'Uttar Pradesh', district: 'Ballia', market: 'Ballia', commodity: 'Wheat', variety: 'Lokwan', arrival_date: y, min_price: 2750, max_price: 2950, modal_price: 2850 },
    { state: 'Uttar Pradesh', district: 'Ballia', market: 'Rasda', commodity: 'Wheat', variety: 'Dara', arrival_date: y, min_price: 2600, max_price: 2700, modal_price: 2650 },
  ];
  const states = [['Uttar Pradesh', 'Ballia'], ['Haryana', 'Karnal'], ['Maharashtra', 'Nagpur']] as const;
  for (const [si, [state, district]] of states.entries()) {
    for (let i = 0; i < 2833; i++) {
      records.push({ state, district, market: `${district} M${i % 7}`, commodity: 'Onion', variety: `V${si}-${i}`, arrival_date: y, min_price: 1000, max_price: 1400, modal_price: 1200 + (i % 5) * 10 });
    }
  }
  for (let i = 0; i < 100; i++) {
    records.push({ state: 'Bihar', district: 'Nowhere', market: 'Nowhere', commodity: 'Onion', variety: `X${i}`, arrival_date: y, min_price: 900, max_price: 1100, modal_price: 1000 });
  }
  const impl = (async (input: RequestInfo | URL) => {
    const u = new URL(String(input));
    calls.push(u);
    expect(u.searchParams.get('api-key')).toBe('test-key');
    expect(u.pathname.endsWith(AGMARKNET_CURRENT)).toBe(true);
    const offset = Number(u.searchParams.get('offset'));
    const limit = Number(u.searchParams.get('limit'));
    const page = records.slice(offset, offset + limit);
    return new Response(JSON.stringify({ status: 'ok', total: records.length, count: page.length, records: page }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { impl, calls, total: records.length };
}

async function fullRun(env: Env, impl: typeof fetch) {
  let r = await runMandiImport(env, { start: true, fetchImpl: impl, map: MAP, pagesPerRun: 5 });
  for (let i = 0; i < 20 && r && r.phase !== 'done'; i++) r = await runMandiImport(env, { fetchImpl: impl, map: MAP, pagesPerRun: 5 });
  return r!;
}

const raw = (env: Env) => (env.DB as unknown as { raw: Sqlite }).raw;

describe('mandiImport (UX 1.1 §8.1)', () => {
  it('imports all India in slices: 9 pages resume across 2 invocations, ≤ 40 subrequests each', async () => {
    const env = await makeEnv();
    const dg = fakeDataGov();
    const r1 = await runMandiImport(env, { start: true, fetchImpl: dg.impl, map: MAP, pagesPerRun: 5 });
    expect([r1!.phase, r1!.page, dg.calls.length]).toEqual(['import', 5, 5]);
    const before = dg.calls.length;
    const r2 = await runMandiImport(env, { fetchImpl: dg.impl, map: MAP, pagesPerRun: 5 });
    expect([r2!.phase, r2!.page, dg.calls.length - before]).toEqual(['rollup', 9, 4]);
    expect(dg.calls.length - before).toBeLessThanOrEqual(40);
    expect(r2!.rows).toBe(dg.total);
    // ≥ 95% of rows get an LGD district; the rest are listed.
    expect(r2!.matchedPct).toBeGreaterThanOrEqual(95);
    expect(r2!.unmatched).toEqual({ 'Bihar|Nowhere': 100 });
    const n = raw(env).prepare('SELECT COUNT(*) AS n, COUNT(district_lgd) AS m FROM mandi_prices').get() as { n: number; m: number };
    expect(n.m / n.n).toBeGreaterThanOrEqual(0.95);
    // No cursor work left after done; without a cursor a continue is a no-op.
    const done = await fullRun(env, dg.impl);
    expect(done.phase).toBe('done');
    expect(await runMandiImport(env, { fetchImpl: dg.impl, map: MAP })).toBeNull();
    const run = raw(env).prepare("SELECT ok, notes FROM job_runs WHERE job = 'mandiImport'").get() as { ok: number; notes: string };
    expect(run.ok).toBe(1);
    expect(JSON.parse(run.notes)).toMatchObject({ matchedPct: expect.any(Number), unmatched: { 'Bihar|Nowhere': 100 } });
  });

  it('rolls up into mandi_series (market and district level) and maps markets', async () => {
    const env = await makeEnv();
    await fullRun(env, fakeDataGov().impl);
    const db = raw(env);
    const month = daysAgo(1).slice(0, 7);
    const ballia = db.prepare("SELECT months FROM mandi_series WHERE district_lgd = '126' AND market = 'Ballia' AND commodity = 'Wheat'").get() as { months: string };
    // One day: median of the two varieties.
    expect(JSON.parse(ballia.months)).toEqual([[month, 2840, 2840, 2840, 1]]);
    const district = db.prepare("SELECT months FROM mandi_series WHERE district_lgd = '126' AND market = '' AND commodity = 'Wheat'").get() as { months: string };
    expect(JSON.parse(district.months)).toEqual([[month, 2830, 2830, 2830, 1]]);
    expect(db.prepare("SELECT market, district_lgd, state_lgd FROM mandi_markets WHERE market IN ('Ballia', 'Rasda') ORDER BY market").all()).toEqual([
      { market: 'Ballia', district_lgd: '126', state_lgd: '9' },
      { market: 'Rasda', district_lgd: '126', state_lgd: '9' },
    ]);
    expect(db.prepare("SELECT district_id FROM mandi_map WHERE market = 'Karnal M1'").get()).toEqual({ district_id: 'hr-karnal' });
  });

  it('the series upsert merges months: new months replace old ones, oldest first', async () => {
    const env = await makeEnv();
    const up = (months: unknown[]) => env.DB.prepare(SERIES_UPSERT).bind('126', 'Ballia', 'Wheat', JSON.stringify(months), '2026-12-14').run();
    await up([['2026-10', 1, 1, 1, 1], ['2026-12', 5, 5, 5, 5]]);
    await up([['2026-11', 2, 2, 2, 2], ['2026-12', 9, 9, 9, 9]]);
    const row = raw(env).prepare('SELECT months FROM mandi_series').get() as { months: string };
    expect(JSON.parse(row.months)).toEqual([
      ['2026-10', 1, 1, 1, 1],
      ['2026-11', 2, 2, 2, 2],
      ['2026-12', 9, 9, 9, 9],
    ]);
    expect(mergeMonths([['2026-10', 1, 1, 1, 1]], [['2026-09', 3, 3, 3, 3]]).map((m) => m[0])).toEqual(['2026-09', '2026-10']);
  });

  it('prunes daily rows older than 120 days, only once history is in mandi_series', async () => {
    const env = await makeEnv();
    const db = raw(env);
    const ins = db.prepare("INSERT INTO mandi_prices (date, state, district, market, commodity, variety, modal) VALUES (?, 'S', 'D', 'M', 'Wheat', '', 2000)");
    for (const d of [daysAgo(400), daysAgo(121), daysAgo(119), daysAgo(5)]) ins.run(d);
    const count = () => (db.prepare("SELECT COUNT(*) AS n FROM mandi_prices WHERE market = 'M'").get() as { n: number }).n;
    await fullRun(env, fakeDataGov().impl);
    expect(count()).toBe(4); // history not loaded yet: keep everything
    await env.KV.put(MANDI_HISTORY_READY_KEY, '2026-12-14');
    const r = await fullRun(env, fakeDataGov().impl);
    expect(count()).toBe(2);
    expect(r.pruned).toBe(2);
  });

  it('refuses without the key', async () => {
    await expect(runMandiImport(await makeEnv({ DATA_GOV_IN_API_KEY: undefined }), { start: true })).rejects.toThrow(/API key/);
  });
});

describe('GET /v1/mandi and /v1/mandi/trend', () => {
  it('latest prices per market by content id or LGD code, and the trend from daily rows + mandi_series', async () => {
    const env = await makeEnv();
    await fullRun(env, fakeDataGov().impl);
    const app = createApp();
    const auth = { headers: { authorization: `Bearer ${await token()}` } };

    expect((await app.request('/v1/mandi?district=up-ballia&commodity=wheat', {}, env)).status).toBe(401);
    for (const district of ['up-ballia', '126']) {
      const res = await app.request(`/v1/mandi?district=${district}&commodity=wheat`, auth, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { markets: { market: string; date: string; modal: number; min: number; max: number; varieties: number }[] };
      expect(body.markets[0]).toEqual({ market: 'Ballia', date: daysAgo(1), min: 2700, max: 2950, modal: 2840, varieties: 2 });
      expect(body.markets.map((m) => m.market)).toEqual(['Ballia', 'Rasda']);
    }
    expect((await app.request('/v1/mandi?district=up-ballia&commodity=nope', auth, env)).status).toBe(400);

    // 3 years of monthly history in mandi_series (as the backfill leaves it).
    const months = Array.from({ length: 40 }, (_, i) => monthMinus(TODAY, i + 1)).reverse().map((m) => [m, 2000, 1900, 2100, 20]);
    await env.DB.prepare(SERIES_UPSERT).bind('126', 'Ballia', 'Wheat', JSON.stringify(months), TODAY).run();
    const t = await app.request('/v1/mandi/trend?market=Ballia&commodity=wheat', auth, env);
    expect(t.status).toBe(200);
    const trend = (await t.json()) as { series: { month: string }[]; expected: { years: number } | null };
    expect(trend.series.length).toBeGreaterThanOrEqual(35);
    expect(trend.series.length).toBeLessThanOrEqual(36);
    expect(trend.expected?.years).toBe(3);
  });

  it('import is admin only', async () => {
    const env = await makeEnv();
    const app = createApp();
    const res = await app.request('/v1/mandi/import', { method: 'POST', headers: { authorization: `Bearer ${await token('agent')}` } }, env);
    expect(res.status).toBe(403);
  });
});

describe('GET /v1/mandi/forecast and /v1/mandi/compare (UX 1.1 §9, §5.5)', () => {
  // 6 years of Ballia wheat with a pre-harvest peak, district level (market '').
  const SHAPE = [1.12, 1.15, 1.1, 0.86, 0.84, 0.92, 0.97, 1.0, 1.0, 1.0, 1.02, 1.02];
  function seedSeries(env: Env, years: number) {
    const end = Number(TODAY.slice(0, 4)) * 12 + Number(TODAY.slice(5, 7)) - 2;
    const months = Array.from({ length: years * 12 }, (_, k) => {
      const i = end - years * 12 + 1 + k;
      return [`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, Math.round(2200 * SHAPE[i % 12]!), null, null, 20];
    });
    raw(env).prepare(`INSERT INTO mandi_series (district_lgd, market, commodity, months, updated) VALUES ('126', '', 'Wheat', ?, ?)`).run(JSON.stringify(months), TODAY);
    raw(env).prepare(`INSERT INTO mandi_markets (market, district_lgd, state_lgd, last_seen) VALUES ('Ballia', '126', '9', ?), ('Agra', '118', '9', ?), ('Kanpur', '157', '9', ?)`).run(TODAY, TODAY, TODAY);
  }
  const get = async (env: Env, url: string) => createApp().request(url, { headers: { authorization: `Bearer ${await token()}` } }, env);

  it('monthly forecast: 6 points with a band, best month, 12 months of history; cached in KV for the day', async () => {
    const env = await makeEnv();
    seedSeries(env, 6);
    const res = await get(env, '/v1/mandi/forecast?district=126&commodity=wheat');
    expect(res.status).toBe(200);
    const body = (await res.json()) as MandiForecastRes;
    expect(body.source).toBe('agmarknet');
    expect(body.history).toHaveLength(12);
    expect(body.forecast).toMatchObject({ method: 'seasonal-naive-trend@1', granularity: 'month', basis: 'district', districtLgd: '126' });
    expect(body.forecast!.points).toHaveLength(6);
    expect(body.forecast!.yearsUsed).toBeGreaterThanOrEqual(5);
    const store = (env.KV as unknown as { store: Map<string, string> }).store;
    expect([...store.keys()].filter((k) => k.startsWith(FORECAST_CACHE.prefix))).toHaveLength(2);
    // A second call reads the cache, not D1.
    raw(env).exec('DELETE FROM mandi_series');
    expect(((await (await get(env, '/v1/mandi/forecast?district=126&commodity=wheat')).json()) as MandiForecastRes).forecast).not.toBeNull();
  });

  it('no forecast under 3 years of data; the cache stops writing at the daily cap', async () => {
    const env = await makeEnv();
    seedSeries(env, 2);
    const store = (env.KV as unknown as { store: Map<string, string> }).store;
    store.set(`${FORECAST_CACHE.prefix}writes:${TODAY}`, String(FORECAST_CACHE.dailyWriteCap));
    const body = (await (await get(env, '/v1/mandi/forecast?district=126&commodity=wheat')).json()) as MandiForecastRes;
    expect(body.forecast).toBeNull();
    expect(body.history.length).toBeGreaterThan(0);
    expect([...store.keys()].filter((k) => k.startsWith(FORECAST_CACHE.prefix))).toHaveLength(1);
  });

  it('daily estimate: 30 points from the last 90 days', async () => {
    const env = await makeEnv();
    const ins = raw(env).prepare(`INSERT INTO mandi_prices (state, district, market, commodity, variety, date, min, max, modal, district_lgd, state_lgd) VALUES ('Uttar Pradesh', 'Ballia', 'Ballia', 'Wheat', 'Dara', ?, 2400, 2600, ?, '126', '9')`);
    for (let d = 60; d >= 1; d--) ins.run(daysAgo(d), 2400 + (60 - d) * 2);
    const body = (await (await get(env, '/v1/mandi/forecast?district=126&commodity=wheat&granularity=day')).json()) as MandiForecastRes;
    expect(body.history).toHaveLength(60);
    expect(body.forecast).toMatchObject({ method: 'short-trend@1', granularity: 'day' });
    expect(body.forecast!.points).toHaveLength(30);
  });

  it('compare: district markets and the 3 best-paying markets elsewhere in the state', async () => {
    const env = await makeEnv();
    seedSeries(env, 1);
    const ins = raw(env).prepare(`INSERT INTO mandi_prices (state, district, market, commodity, variety, date, min, max, modal, district_lgd, state_lgd) VALUES ('Uttar Pradesh', 'x', ?, 'Wheat', ?, ?, NULL, NULL, ?, ?, '9')`);
    ins.run('Ballia', 'Dara', daysAgo(1), 2500, '126');
    ins.run('Ballia', 'Dara', daysAgo(3), 2300, '126');
    ins.run('Agra', 'Dara', daysAgo(2), 2700, '118');
    ins.run('Kanpur', 'Dara', daysAgo(2), 2600, '157');
    ins.run('Kanpur', 'Old', daysAgo(20), 9999, '157');
    const res = await get(env, '/v1/mandi/compare?district=126&commodity=wheat');
    expect(res.status).toBe(200);
    const body = (await res.json()) as MandiCompareRes;
    expect(body.district).toEqual([{ market: 'Ballia', commodity: 'Wheat', commodityId: 'wheat', date: daysAgo(1), min: 2500, max: 2500, modal: 2500 }]);
    expect(body.stateTop.map((p) => [p.market, p.modal, p.districtLgd])).toEqual([
      ['Agra', 2700, '118'],
      ['Kanpur', 2600, '157'],
    ]);
  });

  it('takes a content district id, rejects an unknown district, needs sign-in', async () => {
    const env = await makeEnv();
    seedSeries(env, 6);
    expect(((await (await get(env, '/v1/mandi/forecast?district=up-ballia&commodity=wheat')).json()) as MandiForecastRes).forecast?.districtLgd).toBe('126');
    expect((await get(env, '/v1/mandi/forecast?district=nowhere&commodity=wheat')).status).toBe(400);
    expect((await createApp().request('/v1/mandi/compare?district=126&commodity=wheat', {}, env)).status).toBe(401);
  });
});

describe('GET /v1/mandi/markets and the 1.1 GET /v1/mandi (UX 1.1 §5.4)', () => {
  const get = async (env: Env, url: string) => createApp().request(url, { headers: { authorization: `Bearer ${await token()}` } }, env);
  async function seeded() {
    const env = await makeEnv();
    raw(env).prepare(`INSERT INTO mandi_markets (market, district_lgd, state_lgd, last_seen) VALUES ('Rasda', '126', '9', ?), ('Ballia', '126', '9', ?), ('Old', '126', '9', ?)`).run(daysAgo(2), daysAgo(1), daysAgo(60));
    const ins = raw(env).prepare(`INSERT INTO mandi_prices (state, district, market, commodity, variety, date, min, max, modal, district_lgd, state_lgd) VALUES ('Uttar Pradesh', 'Ballia', ?, ?, ?, ?, ?, ?, ?, '126', '9')`);
    ins.run('Ballia', 'Wheat', 'Dara', daysAgo(1), 2400, 2600, 2500);
    ins.run('Ballia', 'Wheat', 'Lokwan', daysAgo(1), 2500, 2700, 2600);
    ins.run('Ballia', 'Wheat', 'Dara', daysAgo(16), 2200, 2400, 2300);
    ins.run('Ballia', 'Onion', 'Red', daysAgo(3), null, null, 1500);
    ins.run('Ballia', 'Garlic', 'Desi', daysAgo(40), 5000, 6000, 5500);
    ins.run('Rasda', 'Wheat', 'Dara', daysAgo(2), 2300, 2500, 2400);
    return env;
  }

  it('markets: reported in the last 30 days, latest first', async () => {
    const body = (await (await get(await seeded(), '/v1/mandi/markets?district=126')).json()) as MandiMarketsRes;
    expect(body.markets).toEqual([
      { market: 'Ballia', lastSeen: daysAgo(1) },
      { market: 'Rasda', lastSeen: daysAgo(2) },
    ]);
  });

  it('all commodities at a mandi with the 14-day change; defaults to the latest mandi; drops stale ones', async () => {
    const env = await seeded();
    const body = (await (await get(env, '/v1/mandi?district=126')).json()) as MandiLatestRes;
    expect(body.market).toBe('Ballia');
    expect(body.prices).toEqual([
      { market: 'Ballia', commodity: 'Wheat', commodityId: 'wheat', date: daysAgo(1), min: 2400, max: 2700, modal: 2550, change14dPct: 10.9 },
      { market: 'Ballia', commodity: 'Onion', commodityId: 'onion', date: daysAgo(3), min: 1500, max: 1500, modal: 1500 },
    ]);
    const rasda = (await (await get(env, '/v1/mandi?district=126&market=Rasda')).json()) as MandiLatestRes;
    expect(rasda.prices.map((p) => [p.commodity, p.modal])).toEqual([['Wheat', 2400]]);
  });

  it('forecast and compare accept an Agmarknet name that is not one of our crops', async () => {
    const env = await seeded();
    const res = await get(env, `/v1/mandi/compare?district=126&commodity=${encodeURIComponent('Onion')}`);
    expect(((await res.json()) as MandiCompareRes).district.map((p) => p.modal)).toEqual([1500]);
  });
});

describe('mandiImport outages (data.gov.in 521, 14 Dec 2026)', () => {
  /** Fails the first `down` calls with HTTP 521, then serves the fake dataset. */
  const flaky = (down: number) => {
    const dg = fakeDataGov();
    let n = 0;
    const impl = (async (input: RequestInfo | URL) => (n++ < down ? new Response('down', { status: 521 }) : dg.impl(input))) as typeof fetch;
    return { impl, dg };
  };

  it('keeps retrying through a long outage and still finishes ok', async () => {
    const env = await makeEnv();
    const { impl, dg } = flaky(10);
    let r = await runMandiImport(env, { start: true, fetchImpl: impl, map: MAP, pagesPerRun: 5 });
    for (let i = 0; i < 40 && r && r.phase !== 'done'; i++) r = await runMandiImport(env, { fetchImpl: impl, map: MAP, pagesPerRun: 5 });
    expect(r!.phase).toBe('done');
    expect(r!.rows).toBe(dg.total);
    expect(r!.failures).toHaveLength(10);
  });

  it('after maxFailures the import keeps the pages it got and rolls them up', async () => {
    const env = await makeEnv();
    const dg = fakeDataGov();
    let calls = 0;
    // Page 0 works, then data.gov.in stays down.
    const impl = (async (input: RequestInfo | URL) => (calls++ === 0 ? dg.impl(input) : new Response('down', { status: 521 }))) as typeof fetch;
    let r = await runMandiImport(env, { start: true, fetchImpl: impl, map: MAP, pagesPerRun: 1 });
    for (let i = 0; i < 40 && r && r.phase !== 'done'; i++) r = await runMandiImport(env, { fetchImpl: impl, map: MAP, pagesPerRun: 1 });
    expect([r!.phase, r!.page, r!.rows, r!.failures.length]).toEqual(['done', 1, 1000, MANDI_IMPORT.maxFailures]);
    expect(r!.rolled).toBe(r!.districts.length);
    const series = raw(env).prepare('SELECT COUNT(*) AS n FROM mandi_series').get() as { n: number };
    expect(series.n).toBeGreaterThan(0);
  });

  it("a continue tick resumes today's run once if it gave up while importing", async () => {
    const env = await makeEnv();
    const dg = fakeDataGov();
    const kv = env.KV as unknown as { store: Map<string, string> };
    kv.store.set(
      'mandi:cursor',
      JSON.stringify({ date: TODAY, phase: 'done', page: 1, rows: 1000, matched: 1000, districts: [], months: [], rolled: 0, pruned: 0, unmatched: {}, failures: ['import@1: data.gov.in 521', 'import@1: data.gov.in 521', 'import@1: data.gov.in 521'], startedAt: '2026-12-14T13:00:00Z' }),
    );
    let r = await runMandiImport(env, { fetchImpl: dg.impl, map: MAP, pagesPerRun: 5 });
    expect([r!.resumed, r!.failures]).toEqual([true, []]);
    expect(dg.calls[0]!.searchParams.get('offset')).toBe('1000');
    for (let i = 0; i < 20 && r && r.phase !== 'done'; i++) r = await runMandiImport(env, { fetchImpl: dg.impl, map: MAP, pagesPerRun: 5 });
    expect(r!.phase).toBe('done');
    // Done with no import failures (or already resumed): nothing more to do.
    expect(await runMandiImport(env, { fetchImpl: dg.impl, map: MAP })).toBeNull();
    // A run from another day is not resumed.
    kv.store.set('mandi:cursor', JSON.stringify({ ...JSON.parse(kv.store.get('mandi:cursor')!), date: '2026-01-01', resumed: false, failures: ['import@1: x'] }));
    expect(await runMandiImport(env, { fetchImpl: dg.impl, map: MAP })).toBeNull();
  });
});

describe('live top-up (weather-style fallback)', () => {
  const auth = async () => ({ headers: { authorization: `Bearer ${await token()}` } });
  const liveRows = (district: string, n: number) => ({
    status: 'ok',
    total: n,
    count: n,
    records: Array.from({ length: n }, (_, i) => ({
      state: 'Uttar Pradesh',
      district,
      market: i % 2 ? 'Rasda' : 'Ballia',
      commodity: 'Wheat',
      variety: `V${i}`,
      arrival_date: dmy(TODAY),
      min_price: 2600,
      max_price: 2900,
      modal_price: 2800,
    })),
  });

  it('a stale district is fetched live once, saved, and served by the same routes', async () => {
    const env = await makeEnv();
    vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => {
      liveCalls.push(new URL(String(input)));
      return new Response(JSON.stringify(liveRows('Ballia', 4)), { headers: { 'content-type': 'application/json' } });
    }) as typeof fetch);
    const markets = (await (await createApp().request('/v1/mandi/markets?district=126', await auth(), env)).json()) as MandiMarketsRes;
    expect(markets.markets.map((m) => m.market).sort()).toEqual(['Ballia', 'Rasda']);
    expect(liveCalls).toHaveLength(1);
    expect(liveCalls[0]!.searchParams.get('filters[state.keyword]')).toBe('Uttar Pradesh');
    expect(liveCalls[0]!.searchParams.get('filters[district]')).toBe('Ballia');
    const latest = (await (await createApp().request('/v1/mandi?district=126', await auth(), env)).json()) as MandiLatestRes;
    expect(latest.prices[0]).toMatchObject({ commodity: 'Wheat', modal: 2800, date: TODAY });
    // Now fresh: no second live call.
    expect(liveCalls).toHaveLength(1);
  });

  it('a district with fresh stored prices never calls data.gov.in', async () => {
    const env = await makeEnv();
    raw(env)
      .prepare('INSERT INTO mandi_prices (date, state, district, market, commodity, variety, min, max, modal, state_lgd, district_lgd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(daysAgo(1), 'Uttar Pradesh', 'Ballia', 'Ballia', 'Wheat', 'Dara', 2700, 2900, 2830, '9', '126');
    await createApp().request('/v1/mandi/markets?district=126', await auth(), env);
    expect(liveCalls).toHaveLength(0);
  });

  it('data.gov.in down: same answer as before, and no retry for 2 hours', async () => {
    const env = await makeEnv();
    const res = await createApp().request('/v1/mandi?district=126', await auth(), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ districtLgd: '126', prices: [] });
    const n = liveCalls.length;
    expect(n).toBeGreaterThan(0);
    await createApp().request('/v1/mandi/markets?district=126', await auth(), env);
    expect(liveCalls).toHaveLength(n);
    const kv = env.KV as unknown as { store: Map<string, string> };
    expect(kv.store.get(`mandi:live:${TODAY}:126`)).toBe('retry');
  });

  it('a district the name map does not know is skipped', async () => {
    const env = await makeEnv();
    await createApp().request('/v1/mandi/markets?district=99999', await auth(), env);
    expect(liveCalls).toHaveLength(0);
  });
});

describe('C11 GET /v1/admin/health (Data health)', () => {
  it('reports the last import, mandis in 30 days, places/GPS/content versions and forecast writes; staff only', async () => {
    const env = await makeEnv();
    const raw = (env.DB as unknown as { raw: { prepare(s: string): { run(...a: unknown[]): unknown } } }).raw;
    raw.prepare('INSERT INTO job_runs (job, started_at, finished_at, ok, notes) VALUES (?, ?, ?, ?, ?)').run(
      'mandiImport',
      '2026-12-14T13:00:00Z',
      '2026-12-14T13:30:00Z',
      1,
      JSON.stringify({ rows: 9000, matchedPct: 97.5, districts: 512, unmatched: { 'Assam|Hojai': 12, 'Bihar|X': 40 }, failures: [] }),
    );
    raw.prepare('INSERT INTO mandi_markets (market, district_lgd, state_lgd, last_seen) VALUES (?, ?, ?, ?)').run('Ballia', '126', '9', daysAgo(1));
    raw.prepare('INSERT INTO mandi_markets (market, district_lgd, state_lgd, last_seen) VALUES (?, ?, ?, ?)').run('Old', '126', '9', daysAgo(60));
    const kv = env.KV as unknown as { store: Map<string, string> };
    kv.store.set('places:v1:meta', JSON.stringify({ version: 'lgd-2026-12-08' }));
    kv.store.set('places:v1:distpoly:index', '[]');
    kv.store.set(`${FORECAST_CACHE.prefix}writes:${TODAY}`, '7');
    kv.store.set('content:version', 'abc123');
    kv.store.set('mandi:cursor', JSON.stringify({ date: TODAY, phase: 'rollup', page: 10 }));

    const res = await createApp().request('/v1/admin/health', { headers: { authorization: `Bearer ${await token('admin')}` } }, env);
    expect(res.status).toBe(200);
    const body = adminHealthRes.parse(await res.json());
    expect(body.mandiImport).toMatchObject({ ok: true, rows: 9000, matchedPct: 97.5, districts: 512 });
    expect(body.mandiImport!.unmatched[0]).toEqual({ pair: 'Bihar|X', rows: 40 });
    expect(body.mandiRunning).toEqual({ date: TODAY, phase: 'rollup', page: 10 });
    expect([body.mandiMarkets30d, body.latestPriceDate]).toEqual([1, daysAgo(1)]);
    expect([body.placesVersion, body.gpsDataLoaded, body.forecastWritesToday, body.contentVersion]).toEqual(['lgd-2026-12-08', true, 7, 'abc123']);

    const farmer = await createApp().request('/v1/admin/health', { headers: { authorization: `Bearer ${await token()}` } }, env);
    expect(farmer.status).toBe(403);
  });

  it('works on an empty system (nothing imported yet)', async () => {
    const env = await makeEnv();
    const body = adminHealthRes.parse(await (await createApp().request('/v1/admin/health', { headers: { authorization: `Bearer ${await token('zone_manager')}` } }, env)).json());
    expect(body).toMatchObject({ mandiImport: null, mandiRunning: null, mandiMarkets30d: 0, placesVersion: null, gpsDataLoaded: false });
  });
});

describe('pilot districts and the D1 write budget (D14, P0)', () => {
  const onlyBallia: ReadonlySet<string> = new Set(['126']);

  it('the import saves only pilot data districts and counts the rest', async () => {
    const env = await makeEnv();
    const r = await runMandiImport(env, { start: true, fetchImpl: fakeDataGov().impl, map: MAP, pagesPerRun: 20, allow: onlyBallia });
    const db = raw(env);
    const districts = db.prepare('SELECT DISTINCT district_lgd AS d FROM mandi_prices').all() as { d: string }[];
    expect(districts.map((x) => x.d)).toEqual(['126']);
    expect(r!.skipped).toBe(2 * 2833);
    expect(r!.written).toBeGreaterThan(0);
    const w = db.prepare('SELECT rows FROM d1_writes WHERE date = ?').get(istDate()) as { rows: number };
    expect(w.rows).toBeGreaterThanOrEqual(r!.written!);
  });

  it('every content pilot district is a real LGD district with prices once matched', () => {
    expect(PILOT_REGIONS).toHaveLength(55);
    expect(PILOT_DATA_DISTRICTS.has('126')).toBe(true); // Ballia, wave 1
    expect(PILOT_DATA_DISTRICTS.has('484')).toBe(true); // Nagpur, wave 2 (next)
    expect(PILOT_DATA_DISTRICTS.has('566')).toBe(true); // Thrissur, wave 4 (switched on 19 Dec)
    expect(PILOT_DATA_DISTRICTS.has('599')).toBe(false); // not a pilot district
  });

  it('stops for the day once the budget is used', async () => {
    const env = await makeEnv();
    raw(env).prepare('INSERT INTO d1_writes (date, rows) VALUES (?, ?)').run(istDate(), D1_DAILY_WRITE_BUDGET);
    expect(await d1Remaining(env)).toBe(0);
    const r = await runMandiImport(env, { start: true, fetchImpl: fakeDataGov().impl, map: MAP });
    expect(r).toMatchObject({ phase: 'done', budgetStop: true, rows: 0 });
    expect((raw(env).prepare('SELECT COUNT(*) AS n FROM mandi_prices').get() as { n: number }).n).toBe(0);
    expect(await topUpDistrict(env, '126', { fetchImpl: fakeDataGov().impl, map: MAP })).toBe('skipped');
  });

  it('the live top-up skips districts outside the pilot without calling data.gov.in', async () => {
    const env = await makeEnv();
    const dg = fakeDataGov();
    expect(await topUpDistrict(env, '67', { fetchImpl: dg.impl, map: MAP, allow: onlyBallia })).toBe('skipped');
    expect(dg.calls).toHaveLength(0);
  });

  it('Data health shows the write count, budget and pilot districts', async () => {
    const env = await makeEnv();
    raw(env).prepare('INSERT INTO d1_writes (date, rows) VALUES (?, ?)').run(istDate(), 1234);
    const res = await createApp().request('/v1/admin/health', { headers: { Authorization: `Bearer ${await token('admin')}` } }, env);
    expect(res.status).toBe(200);
    const body = adminHealthRes.parse(await res.json());
    expect(body).toMatchObject({ d1WritesToday: 1234, d1WriteBudget: D1_DAILY_WRITE_BUDGET, pilotDataDistricts: 55 });
  });
});
