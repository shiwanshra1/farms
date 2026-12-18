import { z } from 'zod';
import { modelFile, type ModelFile, type Prediction, type TreeNode } from './types';

/**
 * The one model evaluator (docs/PHASE_2_SPEC.md §6.6): the Worker and the phone run the same JSON
 * model file through these functions, so they give the same answer for the same input.
 *
 * - `loadModel(json)` validates a model file (schema + tree structure) and caches it by
 *   `modelVersion`; it returns null for anything invalid, so callers fall back to the baseline.
 * - `evaluate(model, features)` returns one number per output (e.g. `p10`, `p50`, `p90`).
 * - `predictOr(json, features, toPrediction, baseline)` wraps both: trained model when it loads and
 *   runs, otherwise the baseline with `baselineUsed: true`.
 *
 * Trees: a split sends a value `<= t` left, `> t` right; a missing value (null, undefined, NaN)
 * goes left, or right where the node says `m: 1` (the exporter copies LightGBM's choice). Tree outputs are summed, plus `baseScore`, then transformed.
 */

/** Features by name (missing → null) or as an array in the model's `features` order. */
export type FeatureInput =
  Readonly<Record<string, number | null | undefined>> | readonly (number | null | undefined)[];
export type ModelOutput = Record<string, number>;

/** Table models the evaluator can run; other table shapes are data for the caller (e.g. weights). */
const linearTable = z.object({
  type: z.literal('linear'),
  /** Per output: intercept and one coefficient per feature (missing feature → its `fill`, else 0). */
  intercept: z.record(z.string(), z.number()),
  coef: z.record(z.string(), z.array(z.number())),
  fill: z.array(z.number()).optional(),
  transform: z.enum(['identity', 'sigmoid', 'exp']).default('identity'),
});
const lookupTable = z.object({
  type: z.literal('lookup'),
  /** Feature whose value (as a string) picks the row; `default` when there is no row. */
  key: z.string().min(1),
  rows: z.record(z.string(), z.record(z.string(), z.number())),
  default: z.record(z.string(), z.number()).optional(),
});
const runnableTable = z.discriminatedUnion('type', [linearTable, lookupTable]);

const cache = new Map<string, ModelFile>();
const MAX_CACHE = 16;

/** Checks child indices point forward inside the tree and split features exist (no loops, no holes). */
function treesOk(m: Extract<ModelFile, { kind: 'trees' }>): boolean {
  const nf = m.features.length;
  for (const trees of Object.values(m.outputs)) {
    for (const tree of trees) {
      for (let i = 0; i < tree.length; i++) {
        const n = tree[i]!;
        if ('v' in n) {
          if (!Number.isFinite(n.v)) return false;
          continue;
        }
        if (n.f >= nf || !Number.isFinite(n.t)) return false;
        if (n.l <= i || n.r <= i || n.l >= tree.length || n.r >= tree.length) return false;
      }
    }
  }
  return Object.keys(m.outputs).length > 0;
}

function tableOk(m: Extract<ModelFile, { kind: 'table' }>): boolean {
  const t = runnableTable.safeParse(m.table);
  if (!t.success) return true; // a data table (weights, factors): valid, just not runnable here
  if (t.data.type === 'linear') {
    const n = m.features.length;
    const outs = Object.keys(t.data.intercept);
    if (!outs.length || (t.data.fill && t.data.fill.length !== n)) return false;
    return outs.every((o) => t.data.type === 'linear' && t.data.coef[o]?.length === n);
  }
  return m.features.includes(t.data.key);
}

/** Validates and caches a model file. Null when the JSON is not a valid model. */
export function loadModel(json: unknown): ModelFile | null {
  const version = (json as { modelVersion?: unknown } | null)?.modelVersion;
  if (typeof version === 'string') {
    const hit = cache.get(version);
    if (hit) return hit;
  }
  const r = modelFile.safeParse(json);
  if (!r.success) return null;
  const m = r.data;
  if (m.kind === 'trees' ? !treesOk(m) : !tableOk(m)) return null;
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
  cache.set(m.modelVersion, m);
  return m;
}

/** For tests: forget cached models. */
export function clearModelCache(): void {
  cache.clear();
}

const num = (v: number | null | undefined): number =>
  typeof v === 'number' && !Number.isNaN(v) ? v : NaN;

/** Feature values in model order; NaN marks a missing value. */
export function featureVector(
  model: Pick<ModelFile, 'features'>,
  input: FeatureInput,
): Float64Array {
  const x = new Float64Array(model.features.length);
  if (Array.isArray(input)) {
    for (let i = 0; i < x.length; i++)
      x[i] = num((input as readonly (number | null | undefined)[])[i]);
  } else {
    const rec = input as Readonly<Record<string, number | null | undefined>>;
    for (let i = 0; i < x.length; i++) x[i] = num(rec[model.features[i]!]);
  }
  return x;
}

const transforms = {
  identity: (v: number) => v,
  sigmoid: (v: number) => 1 / (1 + Math.exp(-v)),
  exp: (v: number) => Math.exp(v),
} as const;

/**
 * A tree packed into typed arrays (built once per model, cached): `feat[i] < 0` marks a leaf whose
 * value is `thr[i]`. Walking flat arrays is several times faster than walking the JSON objects.
 */
interface Packed {
  feat: Int32Array;
  thr: Float64Array;
  left: Int32Array;
  right: Int32Array;
  /** 1: a missing value goes right. */
  missRight: Uint8Array;
}
const packedCache = new WeakMap<ModelFile, Record<string, Packed[]>>();

function pack(tree: readonly TreeNode[]): Packed {
  const n = tree.length;
  const p: Packed = {
    feat: new Int32Array(n),
    thr: new Float64Array(n),
    left: new Int32Array(n),
    right: new Int32Array(n),
    missRight: new Uint8Array(n),
  };
  for (let i = 0; i < n; i++) {
    const node = tree[i]!;
    if ('v' in node) {
      p.feat[i] = -1;
      p.thr[i] = node.v;
    } else {
      p.feat[i] = node.f;
      p.thr[i] = node.t;
      p.left[i] = node.l;
      p.right[i] = node.r;
      p.missRight[i] = node.m === 1 ? 1 : 0;
    }
  }
  return p;
}

function packed(model: Extract<ModelFile, { kind: 'trees' }>): Record<string, Packed[]> {
  let p = packedCache.get(model);
  if (!p) {
    p = Object.fromEntries(Object.entries(model.outputs).map(([k, trees]) => [k, trees.map(pack)]));
    packedCache.set(model, p);
  }
  return p;
}

function walk(t: Packed, x: Float64Array): number {
  let i = 0;
  // Child indices always point forward (checked on load), so this ends.
  for (let f = t.feat[0]!; f >= 0; f = t.feat[i]!) {
    const v = x[f]!;
    i =
      v > t.thr[i]!
        ? t.right[i]!
        : v <= t.thr[i]!
          ? t.left[i]!
          : t.missRight[i]
            ? t.right[i]!
            : t.left[i]!;
  }
  return t.thr[i]!;
}

/** Runs a model already returned by `loadModel`. Throws for a table that is not runnable. */
export function evaluate(model: ModelFile, input: FeatureInput): ModelOutput {
  const x = featureVector(model, input);
  const out: ModelOutput = {};
  if (model.kind === 'trees') {
    const f = transforms[model.transform];
    for (const [name, trees] of Object.entries(packed(model))) {
      let s = model.baseScore;
      for (const tree of trees) s += walk(tree, x);
      out[name] = f(s);
    }
    return out;
  }
  const t = runnableTable.parse(model.table);
  if (t.type === 'linear') {
    const f = transforms[t.transform];
    for (const [name, b] of Object.entries(t.intercept)) {
      const c = t.coef[name]!;
      let s = b;
      for (let i = 0; i < c.length; i++) {
        const v = Number.isNaN(x[i]!) ? (t.fill?.[i] ?? 0) : x[i]!;
        s += c[i]! * v;
      }
      out[name] = f(s);
    }
    return out;
  }
  const k = x[model.features.indexOf(t.key)]!;
  const row = (Number.isNaN(k) ? undefined : t.rows[String(k)]) ?? t.default;
  if (!row) throw new Error(`no row for ${t.key}=${k}`);
  return { ...row };
}

/**
 * Trained model when it loads and gives finite outputs, else the baseline marked `baselineUsed`.
 * `toPrediction` turns the outputs into a Prediction (range, reasons) for the caller's model.
 */
export function predictOr(
  json: unknown,
  input: FeatureInput,
  toPrediction: (out: ModelOutput, model: ModelFile) => Prediction,
  baseline: () => Prediction,
): Prediction {
  const fallback = () => ({ ...baseline(), baselineUsed: true });
  if (json === null || json === undefined) return baseline();
  const model = loadModel(json);
  if (!model) return fallback();
  try {
    const out = evaluate(model, input);
    if (!Object.values(out).every(Number.isFinite)) return fallback();
    return toPrediction(out, model);
  } catch {
    return fallback();
  }
}
