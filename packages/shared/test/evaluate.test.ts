import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearModelCache,
  evaluate,
  loadModel,
  predictOr,
  type ModelFile,
  type Prediction,
} from '../src/ml';

/** Written by ml/export/parity.py (`pnpm ml:parity` regenerates it): models, 1,000 rows and Python's predictions. */
const parity = JSON.parse(
  readFileSync(new URL('./fixtures/ml-parity.json', import.meta.url), 'utf8'),
) as {
  models: unknown[];
  rows: (number | null)[][];
  expected: Record<string, number>[];
};

const meta = { trainedAt: '2026-12-19T00:00:00.000Z', dataVersion: 't', metrics: {} };
const tiny = {
  kind: 'trees',
  model: 'yield',
  modelVersion: 'tiny@1',
  ...meta,
  features: ['rain', 'ph'],
  baseScore: 1,
  outputs: {
    p50: [
      [{ f: 0, t: 100, l: 1, r: 2 }, { v: -0.5 }, { f: 1, t: 7, l: 3, r: 4 }, { v: 2 }, { v: 1 }],
    ],
  },
};
const baseline = (): Prediction => ({
  value: 9,
  range: { p10: 8, p50: 9, p90: 10 },
  confidence: 0.5,
  reasons: ['yield_content'],
  modelVersion: 'yield-base@1',
});
const toPrediction = (o: Record<string, number>, m: ModelFile): Prediction => ({
  value: o.p50!,
  confidence: 0.7,
  reasons: ['yield_model'],
  modelVersion: m.modelVersion,
});

beforeEach(() => clearModelCache());

describe('M5 evaluator', () => {
  it('matches the Python walker within 1e-6 on 1,000 rows (trees, identity and sigmoid)', () => {
    const models = parity.models.map((j) => loadModel(j)!);
    expect(models.every(Boolean)).toBe(true);
    expect(parity.rows).toHaveLength(1000);
    let worst = 0;
    parity.rows.forEach((x, i) => {
      const got = Object.assign({}, ...models.map((m) => evaluate(m, x))) as Record<string, number>;
      for (const [k, want] of Object.entries(parity.expected[i]!))
        worst = Math.max(worst, Math.abs(got[k]! - want));
    });
    expect(worst).toBeLessThan(1e-6);
  });

  it('walks splits: <= threshold left, > right, missing left; features by name or by array', () => {
    const m = loadModel(tiny)!;
    expect(evaluate(m, { rain: 50, ph: 8 }).p50).toBe(0.5);
    expect(evaluate(m, { rain: 100, ph: 8 }).p50).toBe(0.5); // equal goes left
    expect(evaluate(m, { rain: 150, ph: 6 }).p50).toBe(3);
    expect(evaluate(m, { rain: 150, ph: 8 }).p50).toBe(2);
    expect(evaluate(m, { rain: 150 }).p50).toBe(3); // ph missing → left
    expect(evaluate(m, [null, 8]).p50).toBe(0.5); // rain missing → left
    expect(evaluate(m, [150, Number.NaN]).p50).toBe(3);
    // m: 1 sends a missing value right instead (LightGBM default_left = false).
    const mr = loadModel({
      ...tiny,
      modelVersion: 'tiny-mr@1',
      outputs: { p50: [[{ f: 0, t: 100, l: 1, r: 2, m: 1 }, { v: -0.5 }, { v: 2 }]] },
    })!;
    expect(evaluate(mr, { rain: 50 }).p50).toBe(0.5);
    expect(evaluate(mr, { rain: 150 }).p50).toBe(3);
    expect(evaluate(mr, {}).p50).toBe(3);
  });

  it('runs linear and lookup tables; data tables load but are not runnable', () => {
    const lin = loadModel({
      kind: 'table',
      model: 'risk',
      modelVersion: 'lin@1',
      ...meta,
      features: ['a', 'b'],
      table: {
        type: 'linear',
        intercept: { p: -1 },
        coef: { p: [2, 0.5] },
        fill: [0, 4],
        transform: 'sigmoid',
      },
    })!;
    expect(evaluate(lin, { a: 0.5, b: 2 }).p).toBeCloseTo(1 / (1 + Math.exp(-1)), 12);
    expect(evaluate(lin, { a: 0.5 }).p).toBeCloseTo(1 / (1 + Math.exp(-2)), 12); // b missing → fill 4
    const look = loadModel({
      kind: 'table',
      model: 'price',
      modelVersion: 'look@1',
      ...meta,
      features: ['month'],
      table: { type: 'lookup', key: 'month', rows: { '4': { mult: 1.1 } }, default: { mult: 1 } },
    })!;
    expect(evaluate(look, { month: 4 }).mult).toBe(1.1);
    expect(evaluate(look, { month: 5 }).mult).toBe(1);
    const data = loadModel({
      kind: 'table',
      model: 'profit',
      modelVersion: 'weights@1',
      ...meta,
      features: ['x'],
      table: { weights: { a: 1 } },
    });
    expect(data).not.toBeNull();
    expect(() => evaluate(data!, {})).toThrow();
  });

  it('rejects invalid model files: bad schema, loops, out-of-range features or children, broken tables', () => {
    const bad = [
      null,
      'not json',
      { ...tiny, kind: 'onnx' },
      { ...tiny, modelVersion: '' },
      { ...tiny, outputs: { p50: [[{ f: 0, t: 1, l: 0, r: 1 }, { v: 1 }]] } }, // loop to itself
      { ...tiny, outputs: { p50: [[{ f: 5, t: 1, l: 1, r: 2 }, { v: 1 }, { v: 2 }]] } }, // feature 5 of 2
      { ...tiny, outputs: { p50: [[{ f: 0, t: 1, l: 1, r: 9 }, { v: 1 }]] } }, // child past the end
      { ...tiny, outputs: {} },
      {
        kind: 'table',
        model: 'risk',
        modelVersion: 'x@1',
        ...meta,
        features: ['a', 'b'],
        table: { type: 'linear', intercept: { p: 0 }, coef: { p: [1] } },
      },
      {
        kind: 'table',
        model: 'price',
        modelVersion: 'y@1',
        ...meta,
        features: ['a'],
        table: { type: 'lookup', key: 'month', rows: {} },
      },
    ];
    for (const j of bad) expect(loadModel(j)).toBeNull();
  });

  it('falls back to the baseline (baselineUsed) when the model is invalid or fails; no model → plain baseline', () => {
    expect(predictOr(tiny, { rain: 150, ph: 6 }, toPrediction, baseline)).toMatchObject({
      value: 3,
      modelVersion: 'tiny@1',
    });
    expect(
      predictOr(
        {
          ...tiny,
          modelVersion: 'broken@1',
          outputs: { p50: [[{ f: 9, t: 1, l: 1, r: 2 }, { v: 1 }, { v: 2 }]] },
        },
        {},
        toPrediction,
        baseline,
      ),
    ).toMatchObject({ value: 9, baselineUsed: true });
    expect(
      predictOr(
        { ...tiny, modelVersion: 'inf@1', outputs: { p50: [[{ v: 1e308 }], [{ v: 1e308 }]] } },
        {},
        toPrediction,
        baseline,
      ),
    ).toMatchObject({ baselineUsed: true });
    const throws = () => {
      throw new Error('boom');
    };
    expect(predictOr(tiny, {}, throws, baseline)).toMatchObject({ value: 9, baselineUsed: true });
    expect(predictOr(undefined, {}, toPrediction, baseline).baselineUsed).toBeUndefined();
  });

  it('caches by modelVersion', () => {
    const a = loadModel(tiny);
    expect(loadModel({ ...tiny })).toBe(a);
  });

  it('scores 20 crops with a 300-tree, depth-6, three-output model in under 5 ms', () => {
    // Spec limits (§6.8 stage 3): ≤ 300 trees, depth ≤ 6. Full binary trees: the worst case.
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const full = (depth: number) => {
      const nodes: object[] = [];
      for (let i = 0; i < 2 ** depth - 1; i++)
        nodes.push({ f: Math.floor(rnd() * 8), t: rnd(), l: 2 * i + 1, r: 2 * i + 2 });
      for (let i = 0; i < 2 ** depth; i++) nodes.push({ v: rnd() - 0.5 });
      return nodes;
    };
    const m = loadModel({
      kind: 'trees',
      model: 'yield',
      modelVersion: 'bench@1',
      ...meta,
      features: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      outputs: {
        p10: Array.from({ length: 100 }, () => full(6)),
        p50: Array.from({ length: 100 }, () => full(6)),
        p90: Array.from({ length: 100 }, () => full(6)),
      },
    })!;
    const crops = Array.from({ length: 20 }, () => Array.from({ length: 8 }, rnd));
    const once = () => crops.map((x) => evaluate(m, x));
    for (let i = 0; i < 10; i++) once();
    const runs = 50;
    const t = performance.now();
    for (let i = 0; i < runs; i++) once();
    expect((performance.now() - t) / runs).toBeLessThan(5);
  });
});
