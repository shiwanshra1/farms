import { beforeEach, describe, expect, it } from 'vitest';
import * as data from '@anvaddya/content';
import { recommend, type EngineInput } from '@anvaddya/server';
import {
  clearModelCache,
  type Crop,
  type CropRegionVariant,
  type RiskCalendarEntry,
} from '@anvaddya/shared';
import type { Env } from '../src/env';
import {
  MAX_MODEL_NODES,
  ML_ACTIVE_KEY,
  activeModels,
  mlModelKey,
  resetModelCache,
} from '../src/ml/models';
import { recordMlRuns } from '../src/ml/runs';

const meta = { trainedAt: '2026-12-19T00:00:00.000Z', dataVersion: 'fixture', metrics: {} };
/** Fixture yield model: 30 qtl/acre when the district median is known, else 12; range ±20%. */
const yieldModel = {
  kind: 'trees',
  model: 'yield',
  modelVersion: 'yield-fixture@1',
  ...meta,
  features: ['district_yield_med5_t_ha'],
  outputs: {
    p10: [[{ f: 0, t: -1, l: 1, r: 2 }, { v: 9.6 }, { v: 24 }]],
    p50: [[{ f: 0, t: -1, l: 1, r: 2 }, { v: 12 }, { v: 30 }]],
    p90: [[{ f: 0, t: -1, l: 1, r: 2 }, { v: 14.4 }, { v: 36 }]],
  },
};

function fakeEnv(kv: Record<string, unknown>, db?: { rows: unknown[][]; fail?: boolean }) {
  let reads = 0;
  const env = {
    KV: {
      get: async (key: string) => {
        reads++;
        return kv[key] === undefined ? null : kv[key];
      },
    },
    DB: {
      prepare: () => ({ bind: (...args: unknown[]) => args }),
      batch: async (stmts: unknown[][]) => {
        if (db?.fail) throw new Error('D1_ERROR: daily write limit');
        db?.rows.push(...stmts);
        return [];
      },
    },
  } as unknown as Env;
  return { env, reads: () => reads };
}

const engineInput = (
  models: EngineInput['models'],
  districtYields?: EngineInput['districtYields'],
): EngineInput => ({
  plot: {
    agroRegionId: 'middle-gangetic-up',
    districtId: 'up-ballia',
    soilType: 'alluvial',
    waterSources: ['canal'],
  },
  targetSowDate: '2027-06-25',
  history: [],
  content: {
    crops: data.crops as Crop[],
    variants: data.variants as CropRegionVariant[],
    riskCalendar: data.riskCalendar as RiskCalendarEntry[],
    medianRsPerQtl: data.mandiPlaceholders.medianRsPerQtlByCrop as Record<string, number>,
  },
  models,
  districtYields,
});

beforeEach(() => {
  resetModelCache();
  clearModelCache();
});

describe('M6 serving trained models', () => {
  it('no active list → no models; the engine uses the baselines', async () => {
    const { env } = fakeEnv({});
    expect(await activeModels(env)).toEqual({});
    const out = recommend(engineInput({}));
    expect(out.modelVersions.yield).toBe('yield-base@1');
    expect(out.usage.yield).toMatchObject({ modelVersion: 'yield-base@1', baselineUsed: 0 });
  });

  it('loads the active model from KV once per isolate and the engine uses it', async () => {
    const { env, reads } = fakeEnv({
      [ML_ACTIVE_KEY]: { yield: 'yield-fixture@1', price: 'ignored@1' },
      [mlModelKey('yield-fixture@1')]: yieldModel,
    });
    const models = await activeModels(env, 1_000);
    expect(models.yield?.modelVersion).toBe('yield-fixture@1');
    await activeModels(env, 2_000); // within 5 minutes: no new KV reads
    expect(reads()).toBe(2);
    await activeModels(env, 1_000 + 6 * 60_000); // index re-read, model still cached
    expect(reads()).toBe(3);

    const out = recommend(engineInput(models));
    expect(out.modelVersions.yield).toBe('yield-fixture@1');
    expect(out.usage.yield).toMatchObject({ modelVersion: 'yield-fixture@1', baselineUsed: 0 });
    const paddy = out.ranked.find((r) => r.cropId === 'paddy')!;
    expect(paddy.returnPerAcre).toBe(
      Math.round(
        12 * (data.mandiPlaceholders.medianRsPerQtlByCrop as Record<string, number>).paddy!,
      ),
    );
    const withHistory = recommend(
      engineInput(models, [{ cropId: 'paddy', season: 'kharif', year: 2014, yieldTHa: 2.5 }]),
    );
    expect(withHistory.ranked.find((r) => r.cropId === 'paddy')!.returnPerAcre).toBeGreaterThan(
      paddy.returnPerAcre,
    );
  });

  it('a listed model that is missing, invalid, of the wrong kind or too big falls back with baselineUsed', async () => {
    const big = {
      ...yieldModel,
      modelVersion: 'yield-big@1',
      outputs: { p50: [Array.from({ length: MAX_MODEL_NODES + 1 }, () => ({ v: 1 }))] },
    };
    const cases: Record<string, unknown> = {
      'yield-missing@1': undefined,
      'yield-bad@1': { kind: 'trees', model: 'yield' },
      'yield-wrong@1': { ...yieldModel, modelVersion: 'yield-wrong@1', model: 'risk' },
      'yield-big@1': big,
    };
    for (const [version, file] of Object.entries(cases)) {
      resetModelCache();
      clearModelCache();
      const { env } = fakeEnv({ [ML_ACTIVE_KEY]: { yield: version }, [mlModelKey(version)]: file });
      const models = await activeModels(env);
      expect(models.yield).toBeNull();
      // The route passes a listed-but-broken model as an invalid file.
      const out = recommend(engineInput({ yield: { invalid: true } }));
      expect(out.modelVersions.yield).toBe('yield-base@1');
      expect(out.usage.yield!.baselineUsed).toBe(out.usage.yield!.predictions);
      expect(out.usage.yield!.baselineUsed).toBeGreaterThan(0);
    }
  });

  it('a model without the p10/p50/p90 outputs falls back too', () => {
    const noQuantiles = {
      ...yieldModel,
      modelVersion: 'yield-p50only@1',
      outputs: { p50: yieldModel.outputs.p50 },
    };
    const out = recommend(engineInput({ yield: noQuantiles }));
    expect(out.usage.yield!.baselineUsed).toBeGreaterThan(0);
    expect(out.modelVersions.yield).toBe('yield-base@1');
  });

  it('ml_runs: one upsert per model with counters only; a D1 error never fails the plan', async () => {
    const out = recommend(engineInput({ yield: yieldModel }));
    const db = { rows: [] as unknown[][] };
    const { env } = fakeEnv({}, db);
    expect(await recordMlRuns(env, out.usage, '2026-12-19')).toBe(5);
    expect(db.rows.map((r) => r[1]).sort()).toEqual([
      'price',
      'profit',
      'risk',
      'suitability',
      'yield',
    ]);
    for (const r of db.rows) {
      expect(r[0]).toBe('2026-12-19');
      expect(r.slice(3, 6).every((n) => Number.isInteger(n))).toBe(true);
      expect(r[6]).toBeNull(); // no histogram: the fixture model has no training reference (M8)
    }
    expect(db.rows.find((r) => r[1] === 'yield')![2]).toBe('yield-fixture@1');
    expect(await recordMlRuns(fakeEnv({}, { rows: [], fail: true }).env, out.usage)).toBe(0);
    expect(await recordMlRuns(env, {})).toBe(0);
  });
});
