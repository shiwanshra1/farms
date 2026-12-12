import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import * as data from '@anvaddya/content';
import { AGMARKNET_CURRENT, AGMARKNET_HISTORY, JWKS_CACHE_KEY } from '@anvaddya/server';
import type { Role } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { buildBundle, CONTENT_BUNDLE_KEY, type ContentFiles } from '../src/content/bundle';
import { BACKFILL_KEY, istToday, runMandiImport } from '../src/jobs/mandiImport';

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

/** data.gov.in stand-in: today's prices for Ballia and Karnal; Ballia wheat history. */
function fakeDataGov() {
  const calls: URL[] = [];
  const impl = (async (input: RequestInfo | URL) => {
    const u = new URL(String(input));
    calls.push(u);
    expect(u.searchParams.get('api-key')).toBe('test-key');
    const district = u.searchParams.get('filters[district]') ?? u.searchParams.get('filters[District]');
    let records: Record<string, unknown>[] = [];
    if (u.pathname.endsWith(AGMARKNET_CURRENT) && district === 'Ballia') {
      records = [
        { state: 'Uttar Pradesh', district: 'Ballia', market: 'Ballia', commodity: 'Wheat', variety: 'Dara', arrival_date: dmy(daysAgo(1)), min_price: 2700, max_price: 2900, modal_price: 2830 },
        { state: 'Uttar Pradesh', district: 'Ballia', market: 'Ballia', commodity: 'Wheat', variety: 'Lokwan', arrival_date: dmy(daysAgo(1)), min_price: 2750, max_price: 2950, modal_price: 2850 },
        { state: 'Uttar Pradesh', district: 'Ballia', market: 'Rasda', commodity: 'Wheat', variety: 'Dara', arrival_date: dmy(daysAgo(1)), min_price: 2600, max_price: 2700, modal_price: 2650 },
        { state: 'Uttar Pradesh', district: 'Ballia', market: 'Ballia', commodity: 'Paddy(Common)', variety: 'Other', arrival_date: dmy(daysAgo(1)), min_price: 2450, max_price: 2450, modal_price: 2450 },
      ];
    } else if (u.pathname.endsWith(AGMARKNET_CURRENT) && district === 'Karnal') {
      records = [{ state: 'Haryana', district: 'Karnal', market: 'Karnal', commodity: 'Wheat', variety: 'Other', arrival_date: dmy(daysAgo(1)), min_price: 2500, max_price: 2600, modal_price: 2550 }];
    } else if (u.pathname.endsWith(AGMARKNET_HISTORY) && district === 'Ballia' && u.searchParams.get('filters[Commodity]') === 'Wheat') {
      expect(u.searchParams.get('sort[Arrival_Date]')).toBe('desc');
      // Newest first, every 10 days back 4 years (the job keeps 3 years and stops paging).
      const offset = Number(u.searchParams.get('offset'));
      const limit = Number(u.searchParams.get('limit'));
      const all = Array.from({ length: 150 }, (_, i) => daysAgo(10 * i + 2));
      records = all.slice(offset, offset + limit).map((d) => ({ State: 'Uttar Pradesh', District: 'Ballia', Market: 'Ballia', Commodity: 'Wheat', Variety: 'Dara', Arrival_Date: dmy(d), Min_Price: '2000', Max_Price: '2200', Modal_Price: String(2000 + Number(d.slice(0, 4)) - 2020) }));
    }
    return new Response(JSON.stringify({ status: 'ok', total: records.length, records }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { impl, calls };
}

describe('mandiImport', () => {
  it("stores yesterday's prices for the launch districts, maps markets, and backfills history", async () => {
    const env = await makeEnv();
    const dg = fakeDataGov();
    const r = await runMandiImport(env, { fetchImpl: dg.impl, backfillPairs: 1 });
    expect(r.failures).toEqual([]);
    expect(r.districts).toBe(3); // Ballia, Karnal, Nagpur (Nagpur reported nothing)
    expect(r.rows).toBe(5);
    expect(r.backfilled).toEqual(['up-ballia|wheat']);
    const db = (env.DB as unknown as { raw: Sqlite }).raw;
    const y = db.prepare('SELECT COUNT(*) AS n FROM mandi_prices WHERE date = ?').get(daysAgo(1)) as { n: number };
    expect(y.n).toBeGreaterThanOrEqual(5);
    expect(db.prepare('SELECT market, district_id FROM mandi_map ORDER BY market').all()).toEqual([
      { market: 'Ballia', district_id: 'up-ballia' },
      { market: 'Karnal', district_id: 'hr-karnal' },
      { market: 'Rasda', district_id: 'up-ballia' },
    ]);
    // History: about 3 years at one row per 10 days, nothing older.
    const old = db.prepare("SELECT MIN(date) AS d, COUNT(*) AS n FROM mandi_prices WHERE variety = 'Dara' AND market = 'Ballia'").get() as { d: string; n: number };
    expect(old.n).toBeGreaterThan(105);
    expect(old.n).toBeLessThan(115);
    expect(old.d >= daysAgo(3 * 366 + 31)).toBe(true);
    expect(JSON.parse((await env.KV.get(BACKFILL_KEY)) ?? "[]")).toEqual(['up-ballia|wheat']);
    const run = db.prepare("SELECT ok, notes FROM job_runs WHERE job = 'mandiImport'").get() as { ok: number; notes: string };
    expect(run.ok).toBe(1);
    // The next run moves on to the next pair.
    const r2 = await runMandiImport(env, { fetchImpl: dg.impl, backfillPairs: 1 });
    expect(r2.backfilled).toEqual(['up-ballia|paddy']);
  });

  it('refuses without the key', async () => {
    await expect(runMandiImport(await makeEnv({ DATA_GOV_IN_API_KEY: undefined }))).rejects.toThrow(/API key/);
  });
});

describe('GET /v1/mandi and /v1/mandi/trend', () => {
  it('latest prices per market for a crop, and the 36-month trend', async () => {
    const env = await makeEnv();
    await runMandiImport(env, { fetchImpl: fakeDataGov().impl, backfillPairs: 1 });
    const app = createApp();
    const auth = { headers: { authorization: `Bearer ${await token()}` } };

    expect((await app.request('/v1/mandi?district=up-ballia&commodity=wheat', {}, env)).status).toBe(401);
    const res = await app.request('/v1/mandi?district=up-ballia&commodity=wheat', auth, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { markets: { market: string; date: string; modal: number; min: number; max: number; varieties: number }[] };
    expect(body.markets[0]).toEqual({ market: 'Ballia', date: daysAgo(1), min: 2700, max: 2950, modal: 2840, varieties: 2 });
    expect(body.markets.map((m) => m.market)).toEqual(['Ballia', 'Rasda']);
    expect((await app.request('/v1/mandi?district=up-ballia&commodity=nope', auth, env)).status).toBe(400);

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
