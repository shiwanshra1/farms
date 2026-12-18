import { beforeEach, describe, expect, it } from 'vitest';
import { clearModelCache, histOf } from '@anvaddya/shared';
import type { Env } from '../src/env';
import { ML_ACTIVE_KEY, ML_DRIFT_KEY, mlModelKey, resetModelCache } from '../src/ml/models';
import { recordMlRuns } from '../src/ml/runs';
import { collectOutcomes, runMlMonitor } from '../src/jobs/mlMonitor';

// D1 is SQLite: run the real migrations on Node's SQLite behind a small D1-shaped adapter.
type Stmt = {
  get(...a: unknown[]): unknown;
  all(...a: unknown[]): unknown[];
  run(...a: unknown[]): unknown;
};
type NodeDb = { exec(sql: string): void; prepare(sql: string): Stmt };
async function sqliteD1() {
  const { DatabaseSync } = (await import('node:sqlite' as string)) as {
    DatabaseSync: new (p: string) => NodeDb;
  };
  const fs = (await import('node:fs' as string)) as {
    readdirSync(p: URL): string[];
    readFileSync(p: URL, e: 'utf8'): string;
  };
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of fs
    .readdirSync(dir)
    .filter((x) => x.endsWith('.sql'))
    .sort())
    db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    first: async () => ({ ...(db.prepare(sql).get(...args) as object) }) as unknown,
    all: async () => ({
      results: db
        .prepare(sql)
        .all(...args)
        .map((r) => ({ ...(r as object) })),
    }),
    run: async () => (db.prepare(sql).run(...args), { meta: {} }),
  });
  const d1 = {
    prepare: (sql: string) => stmt(sql),
    batch: async (list: ReturnType<typeof stmt>[]) => Promise.all(list.map((s) => s.run())),
  };
  const rows = (sql: string) =>
    db
      .prepare(sql)
      .all()
      .map((r) => ({ ...(r as object) })) as Record<string, unknown>[];
  return { d1, rows };
}

async function makeEnv(kv: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(kv).map(([k, v]) => [k, JSON.stringify(v)]));
  const { d1, rows } = await sqliteD1();
  const env = {
    KV: {
      get: async (k: string, t?: string) => {
        const v = store.get(k);
        return v === undefined ? null : t === 'json' ? JSON.parse(v) : v;
      },
      put: async (k: string, v: string) => void store.set(k, v),
    },
    DB: d1,
  } as unknown as Env;
  return { env, store, rows };
}

// Training reference: season rain mostly 500–1100 mm.
const ref = { season_rain_mm: { edges: [500, 800, 1100], counts: [10, 45, 40, 5, 0] } };
const model = {
  kind: 'trees',
  model: 'yield',
  modelVersion: 'yield-ref@1',
  trainedAt: '2026-12-19T00:00:00.000Z',
  dataVersion: 't',
  metrics: {},
  features: ['season_rain_mm'],
  inputHist: ref,
  outputs: { p50: [[{ v: 10 }]] },
};
const usage = (n: number) => ({
  yield: { modelVersion: 'yield-ref@1', predictions: n, baselineUsed: 0, missingInputs: 0 },
});
const rains = (values: (number | null)[]) => values.map((v) => ({ season_rain_mm: v }));

beforeEach(() => {
  resetModelCache();
  clearModelCache();
});

describe('M8 ml_runs', () => {
  it('one row per model per day: counters add up and the input histograms merge', async () => {
    const { env, rows } = await makeEnv();
    const h = histOf(rains([600, 900, null]), ref);
    expect(h.season_rain_mm).toEqual([0, 1, 1, 0, 1]);
    await recordMlRuns(env, usage(3), '2026-12-20', { yield: h });
    await recordMlRuns(env, usage(2), '2026-12-20', { yield: histOf(rains([1200, 900]), ref) });
    await recordMlRuns(env, usage(1), '2026-12-20'); // no histogram: the stored one stays
    await recordMlRuns(env, usage(4), '2026-12-21');
    const r = rows('SELECT date, model, predictions, hist FROM ml_runs ORDER BY date');
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ date: '2026-12-20', model: 'yield', predictions: 6 });
    expect(JSON.parse(r[0]!.hist as string)).toEqual({ season_rain_mm: [0, 1, 2, 1, 1] });
    expect(r[1]).toMatchObject({ date: '2026-12-21', predictions: 4, hist: null });
  });
});

describe('M8 weekly drift', () => {
  const live = async (values: number[]) => {
    const e = await makeEnv({
      [ML_ACTIVE_KEY]: { yield: 'yield-ref@1' },
      [mlModelKey('yield-ref@1')]: model,
    });
    // Spread over the week (inside the 7-day window) plus one row too old to count.
    await recordMlRuns(e.env, usage(values.length), '2026-12-22', {
      yield: histOf(rains(values), ref),
    });
    await recordMlRuns(e.env, usage(500), '2026-12-01', {
      yield: histOf(rains(new Array(500).fill(300)), ref),
    });
    return e;
  };
  const now = new Date('2026-12-24T00:00:00Z');
  const noLogs = { get: async () => null, query: async () => [] };

  it('inputs like the training ones: no flag', async () => {
    const values = [
      ...new Array(10).fill(400),
      ...new Array(45).fill(700),
      ...new Array(40).fill(1000),
      ...new Array(5).fill(1200),
    ];
    const { env, store } = await live(values);
    const out = await runMlMonitor(env, { now, fs: noLogs as never });
    expect(out).toMatchObject({
      drift: { yield: { modelVersion: 'yield-ref@1', rows: 100, flagged: false } },
    });
    expect(JSON.parse(store.get(ML_DRIFT_KEY)!)).toMatchObject({
      computedAt: '2026-12-24',
      models: { yield: { flagged: false } },
    });
  });

  it('a shifted distribution (a dry week) raises the flag; the check then waits a week', async () => {
    const { env } = await live(new Array(80).fill(350));
    const out = await runMlMonitor(env, { now, fs: noLogs as never });
    expect(out).toMatchObject({
      drift: { yield: { flagged: true, top: [{ feature: 'season_rain_mm' }] } },
    });
    expect(
      (out as unknown as { drift: { yield: { top: { psi: number }[] } } }).drift.yield.top[0]!.psi,
    ).toBeGreaterThan(0.25);
    expect(
      await runMlMonitor(env, { now: new Date('2026-12-28T00:00:00Z'), fs: noLogs as never }),
    ).toEqual({ skipped: true });
    expect(
      await runMlMonitor(env, { now: new Date('2026-12-31T00:00:00Z'), fs: noLogs as never }),
    ).not.toEqual({ skipped: true });
  });

  it('too few rows never flag', async () => {
    const { env } = await live(new Array(20).fill(350));
    expect(await runMlMonitor(env, { now, fs: noLogs as never })).toMatchObject({
      drift: { yield: { rows: 20, flagged: false } },
    });
  });
});

describe('M8 realised vs predicted', () => {
  it('final harvests and feedback become counters per model version and month (no personal data)', async () => {
    const { env, rows } = await makeEnv();
    const rec = {
      farmerId: 'f1',
      plotId: 'p1',
      targetSowDate: '2027-06-20',
      status: 'approved',
      modelVersions: { yield: 'yield-ref@1', price: 'price-base@1' },
      predicted: {
        'maize-v': {
          yield: { p10: 12, p50: 15, p90: 18 },
          price: { p10: 1900, p50: 2100, p90: 2300 },
        },
        'moong-v': {
          yield: { p10: 3, p50: 4, p90: 5 },
          price: { p10: 6000, p50: 7000, p90: 8000 },
        },
      },
      schemaVersion: 1,
    };
    const plans: Record<string, object> = {
      'farmers/f1/cropPlans/c1': {
        plotId: 'p1',
        cropId: 'maize',
        variantId: 'maize-v',
        contentVersion: 'v',
        sowDate: '2027-06-20',
        areaAcres: 2,
        status: 'harvested',
        recommendationId: 'r1',
        schemaVersion: 1,
      },
      'farmers/f2/cropPlans/c2': {
        plotId: 'p9',
        cropId: 'moong',
        variantId: 'moong-v',
        contentVersion: 'v',
        sowDate: '2027-06-20',
        areaAcres: 1,
        status: 'harvested',
        recommendationId: 'r1',
        schemaVersion: 1,
      },
    };
    const meta = {
      createdAt: '2027-10-20T00:00:00Z',
      updatedAt: '2027-10-20T00:00:00Z',
      schemaVersion: 1,
    };
    const harvest = (
      planId: string,
      plotId: string,
      date: string,
      qty: number,
      qtyUnit: 'qtl' | 'kg',
      last: boolean,
      price?: number,
    ) => ({
      kind: 'harvest',
      planId,
      plotId,
      date,
      qty,
      qtyUnit,
      soldNow: price !== undefined,
      lastPicking: last,
      ...(price ? { priceRsPerQtl: price } : {}),
      ...meta,
    });
    const logsByFarmer: Record<string, { path: string; data: object }[]> = {
      f1: [
        {
          path: 'farmers/f1/logs/l1',
          data: harvest('c1', 'p1', '2027-10-10', 14, 'qtl', false, 2000),
        },
        {
          path: 'farmers/f1/logs/l2',
          data: harvest('c1', 'p1', '2027-10-18', 1600, 'kg', true, 2600),
        },
        {
          path: 'farmers/f1/logs/l3',
          data: {
            kind: 'feedback',
            planId: 'c1',
            plotId: 'p1',
            date: '2027-10-19',
            overall: 4,
            adviceRight: 'yes',
            growAgain: true,
            wentWrong: [],
            ...meta,
          },
        },
      ],
      // 9 qtl on 1 acre against 3–5 predicted: outside the range.
      f2: [{ path: 'farmers/f2/logs/l9', data: harvest('c2', 'p9', '2027-10-15', 9, 'qtl', true) }],
    };
    const all = Object.values(logsByFarmer).flat();
    const fs = {
      get: async (p: string) =>
        p === 'recommendations/r1'
          ? { id: 'r1', path: p, data: rec }
          : plans[p]
            ? { id: 'x', path: p, data: plans[p] }
            : null,
      query: async (_c: string, o: { parent?: string; where?: [string, string, unknown][] }) => {
        if (o.parent)
          return logsByFarmer[o.parent.split('/')[1]!]!.filter(
            (l) => (l.data as { planId: string }).planId === o.where![0]![2],
          ).map((l) => ({ id: 'l', ...l }));
        const kind = o.where![0]![2];
        return all
          .filter((l) => (l.data as { kind: string }).kind === kind)
          .map((l) => ({ id: 'l', ...l }));
      },
    };
    expect(await collectOutcomes(env, '2027-10-01', '2027-11-01', fs as never)).toEqual({
      harvests: 2,
      feedback: 1,
    });
    const r = rows('SELECT * FROM ml_outcomes ORDER BY model');
    // Maize: 14 + 16 qtl on 2 acres = 15 qtl/acre (inside 12–18); sold 30 qtl at (14×2000 + 16×2600)/30 = 2320 (outside 1900–2300).
    // Moong: 9 qtl/acre, outside 3–5, |9 − 4| = 5; the moong plan sold nothing, so no price pair.
    expect(r).toEqual([
      {
        period: '2027-10',
        model: 'price',
        model_version: 'price-base@1',
        harvests: 1,
        inside: 0,
        abs_err: 220,
        feedback_yes: 1,
        feedback_partly: 0,
        feedback_no: 0,
      },
      {
        period: '2027-10',
        model: 'yield',
        model_version: 'yield-ref@1',
        harvests: 2,
        inside: 1,
        abs_err: 5,
        feedback_yes: 1,
        feedback_partly: 0,
        feedback_no: 0,
      },
    ]);
  });
});
