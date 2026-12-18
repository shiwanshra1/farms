import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JWKS_CACHE_KEY } from '@anvaddya/server';
import { adminMlRes, clearModelCache, type Role } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import {
  ML_ACTIVE_KEY,
  ML_DRIFT_KEY,
  ML_OUTLOOK_KEY,
  ML_REGISTRY_KEY,
  activeModels,
  mlModelKey,
  resetModelCache,
} from '../src/ml/models';
import { founderOutlook } from '../src/ml/features';

const PROJECT = 'demo-anvaddya-test';
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: JWK;
beforeAll(async () => {
  keys = await generateKeyPair('RS256', { extractable: true });
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
});
beforeEach(() => {
  resetModelCache();
  clearModelCache();
});

const token = async (role: Role) => {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://securetoken.google.com/${PROJECT}`)
    .setAudience(PROJECT)
    .setSubject(`u-${role}`)
    .setIssuedAt(now - 10)
    .setExpirationTime(now + 3600)
    .sign(keys.privateKey);
};

const meta = {
  trainedAt: '2026-12-19T00:00:00Z',
  dataVersion: 'm1:abc',
  metrics: { mae_qtl_acre: 5.3, baseline_mae_qtl_acre: 5.83 },
  features: ['district_yield_med5_t_ha'],
};
const yieldModel = {
  kind: 'trees',
  model: 'yield',
  modelVersion: 'yield-lgbm@1',
  ...meta,
  outputs: { p10: [[{ v: 9 }]], p50: [[{ v: 10 }]], p90: [[{ v: 11 }]] },
};
const registry = [
  {
    model: 'yield',
    modelVersion: 'yield-lgbm@1',
    trainedAt: meta.trainedAt,
    dataVersion: meta.dataVersion,
    serverOnly: true,
    metrics: meta.metrics,
    nodes: 3,
    bytes: 400,
  },
];

/** KV + D1 doubles: D1 answers the K1 queries from `tables`; a missing table throws like D1 does. */
function makeEnv(opts: { kv?: Record<string, unknown>; tables?: Record<string, unknown> } = {}) {
  const store = new Map<string, string>(
    Object.entries({ [JWKS_CACHE_KEY]: { keys: [jwk] }, ...(opts.kv ?? {}) }).map(([k, v]) => [
      k,
      JSON.stringify(v),
    ]),
  );
  const audits: unknown[][] = [];
  const KV = {
    get: async (k: string, type?: string) => {
      const v = store.get(k);
      return v === undefined ? null : type === 'json' ? JSON.parse(v) : v;
    },
    put: async (k: string, v: string) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  };
  const DB = {
    prepare: (sql: string) => {
      let args: unknown[] = [];
      const table = /(?:FROM|INTO) (\w+)/.exec(sql)![1]!;
      const rows = () => {
        if (!opts.tables || !(table in opts.tables))
          throw new Error(`D1_ERROR: no such table: ${table}`);
        return opts.tables[table] as unknown[];
      };
      const stmt = {
        bind: (...a: unknown[]) => ((args = a), stmt),
        first: async () => rows()[0] ?? null,
        all: async () => ({ results: rows() }),
        run: async () => {
          if (table === 'audit_log') audits.push(args);
          return { meta: {} };
        },
      };
      return stmt;
    },
  };
  const env = {
    KV,
    DB,
    FIREBASE_PROJECT_ID: PROJECT,
    ALLOWED_ORIGINS: 'http://localhost:3000',
  } as unknown as Env;
  return { env, store, audits };
}

async function call(env: Env, method: string, path: string, role: Role, body?: unknown) {
  const res = await createApp().request(
    path,
    {
      method,
      headers: {
        authorization: `Bearer ${await token(role)}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    env,
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe('K1 GET /v1/admin/ml', () => {
  it('staff see the registry, what is live, the feature store, usage and outlooks', async () => {
    const { env } = makeEnv({
      kv: {
        [ML_REGISTRY_KEY]: registry,
        [ML_ACTIVE_KEY]: { yield: 'yield-lgbm@1' },
        [ML_DRIFT_KEY]: {
          computedAt: '2026-12-24',
          models: {
            yield: {
              modelVersion: 'yield-lgbm@1',
              rows: 120,
              flagged: true,
              top: [{ feature: 'season_rain_mm', psi: 0.4 }],
            },
          },
        },
        [ML_OUTLOOK_KEY]: {
          enso: 'la_nina',
          iod: 'neutral',
          imdMonsoon: 'above_normal',
          asOf: '2026-12-01',
        },
      },
      tables: {
        cell_features: [{ n: 24325, b: '2026-12-18' }],
        district_crop_stats: [{ n: 14332, y: 2014 }],
        outlook_history: [
          { n: 922, m: '2026-10', month: '2026-10', enso_phase: 'la_nina', oni: -0.6, iod: 0.1 },
        ],
        ml_outcomes: [
          { model: 'yield', model_version: 'yield-lgbm@1', h: 10, i: 8, e: 25, y: 3, p: 1, n: 0 },
        ],
        ml_runs: [
          {
            date: '2026-12-19',
            model: 'yield',
            model_version: 'yield-lgbm@1',
            predictions: 12,
            baseline_used: 0,
            missing_inputs: 30,
          },
        ],
      },
    });
    const r = await call(env, 'GET', '/v1/admin/ml', 'zone_manager');
    expect(r.status).toBe(200);
    const body = adminMlRes.parse(r.body);
    expect(body.registry).toHaveLength(1);
    expect(body.active).toEqual({ yield: 'yield-lgbm@1' });
    expect(body.baselines.yield).toBe('yield-base@1');
    expect(body.served).toEqual(['suitability', 'yield']);
    expect(body.data.cellFeatures).toEqual({ rows: 24325, builtAt: '2026-12-18' });
    expect(body.data.districtCropStats).toEqual({ rows: 14332, lastYear: 2014 });
    expect(body.usage[0]).toMatchObject({ model: 'yield', predictions: 12 });
    expect(body.outlook?.imdMonsoon).toBe('above_normal');
    // M8: coverage of predicted ranges, error and feedback per version; the drift flag.
    expect(body.outcomes).toEqual([
      {
        model: 'yield',
        modelVersion: 'yield-lgbm@1',
        harvests: 10,
        coverage: 0.8,
        meanAbsError: 2.5,
        feedback: { yes: 3, partly: 1, no: 0 },
      },
    ]);
    expect(body.drift?.models.yield).toMatchObject({
      flagged: true,
      top: [{ feature: 'season_rain_mm', psi: 0.4 }],
    });
  });

  it('works before the tables are loaded (nulls), and farmers cannot see it', async () => {
    const { env } = makeEnv();
    const body = adminMlRes.parse((await call(env, 'GET', '/v1/admin/ml', 'agent')).body);
    expect(body.data).toEqual({
      cellFeatures: null,
      districtCropStats: null,
      outlookHistory: null,
    });
    expect(body.registry).toEqual([]);
    expect(body.usage).toEqual([]);
    expect((await call(env, 'GET', '/v1/admin/ml', 'farmer')).status).toBe(403);
  });
});

describe('K1 POST /v1/admin/ml/active', () => {
  const kv = { [ML_REGISTRY_KEY]: registry, [mlModelKey('yield-lgbm@1')]: yieldModel };

  it('an admin approves an uploaded model: ml:active changes, the Worker serves it, an audit row is written', async () => {
    const { env, store, audits } = makeEnv({ kv });
    const r = await call(env, 'POST', '/v1/admin/ml/active', 'admin', {
      model: 'yield',
      modelVersion: 'yield-lgbm@1',
    });
    expect(r.status).toBe(200);
    expect(JSON.parse(store.get(ML_ACTIVE_KEY)!)).toEqual({ yield: 'yield-lgbm@1' });
    expect((await activeModels(env)).yield?.modelVersion).toBe('yield-lgbm@1');
    expect(audits).toHaveLength(1);
    expect(audits[0]![2]).toBe('ml_activate');
    expect(audits[0]![3]).toBe('yield');
    expect(JSON.parse(audits[0]![5] as string)).toMatchObject({
      from: null,
      to: 'yield-lgbm@1',
      metrics: { mae_qtl_acre: 5.3 },
    });

    // Back to the baseline.
    const back = await call(env, 'POST', '/v1/admin/ml/active', 'admin', {
      model: 'yield',
      modelVersion: null,
    });
    expect(back.body).toEqual({ active: {} });
    expect(audits[1]![2]).toBe('ml_deactivate');
    expect(await activeModels(env)).toEqual({});
  });

  it('only admins; only uploaded, valid versions of a served model', async () => {
    const { env, store } = makeEnv({
      kv: { ...kv, [mlModelKey('yield-broken@1')]: { kind: 'trees' } },
    });
    expect(
      (
        await call(env, 'POST', '/v1/admin/ml/active', 'zone_manager', {
          model: 'yield',
          modelVersion: 'yield-lgbm@1',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(env, 'POST', '/v1/admin/ml/active', 'admin', {
          model: 'yield',
          modelVersion: 'yield-nope@1',
        })
      ).body,
    ).toMatchObject({ error: { code: 'model_not_found' } });
    expect(
      (
        await call(env, 'POST', '/v1/admin/ml/active', 'admin', {
          model: 'price',
          modelVersion: 'yield-lgbm@1',
        })
      ).body,
    ).toMatchObject({ error: { code: 'model_not_served' } });
    store.set(
      ML_REGISTRY_KEY,
      JSON.stringify([...registry, { ...registry[0], modelVersion: 'yield-broken@1' }]),
    );
    expect(
      (
        await call(env, 'POST', '/v1/admin/ml/active', 'admin', {
          model: 'yield',
          modelVersion: 'yield-broken@1',
        })
      ).body,
    ).toMatchObject({ error: { code: 'model_invalid' } });
    expect(store.has(ML_ACTIVE_KEY)).toBe(false);
  });
});

describe('K1 PUT /v1/admin/ml/outlook', () => {
  it('stores the entry (used by plans while ≤ 3 months old), audits it, and removes it with null', async () => {
    const { env, store, audits } = makeEnv();
    const outlook = {
      enso: 'el_nino',
      ensoStrength: 'moderate',
      iod: 'negative',
      imdMonsoon: 'below_normal',
      text: { en: 'Weak monsoon likely', hi: 'कमज़ोर मानसून की संभावना' },
      asOf: '2026-12-01',
    };
    expect((await call(env, 'PUT', '/v1/admin/ml/outlook', 'admin', { outlook })).status).toBe(200);
    expect(await founderOutlook(env, '2027-02-15')).toMatchObject({
      enso: 'el_nino',
      imdMonsoon: 'below_normal',
    });
    expect(await founderOutlook(env, '2027-04-01')).toBeUndefined(); // 4 months old
    expect(audits[0]![2]).toBe('ml_outlook');
    expect(
      (await call(env, 'PUT', '/v1/admin/ml/outlook', 'zone_manager', { outlook })).status,
    ).toBe(403);
    expect(
      (await call(env, 'PUT', '/v1/admin/ml/outlook', 'admin', { outlook: { enso: 'nope' } }))
        .status,
    ).toBe(400);
    await call(env, 'PUT', '/v1/admin/ml/outlook', 'admin', { outlook: null });
    expect(store.has(ML_OUTLOOK_KEY)).toBe(false);
  });
});
