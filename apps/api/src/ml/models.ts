import { z } from 'zod';
import { loadModel, type ModelFile } from '@anvaddya/shared';
import type { Env } from '../env';

/**
 * Trained models in the Worker (M6, docs/PHASE_2_SPEC.md §6.8 stage 6). `content:publish` puts each
 * model file in KV as `ml:model:<modelVersion>` and the approved ones in `ml:active`
 * ({ model id → modelVersion }). The Worker reads `ml:active` at most every 5 minutes and each model
 * once per isolate (cached by version), so a new version goes live without a deploy. Anything wrong
 * (no key, bad JSON, invalid or too big a model) gives no model and the baseline answers.
 */
export const ML_ACTIVE_KEY = 'ml:active';
/** Every uploaded model file's metadata (content:publish), for the console ML page (K1). */
export const ML_REGISTRY_KEY = 'ml:registry';
/** The founder's seasonal outlook entry (K1 / C13). */
export const ML_OUTLOOK_KEY = 'ml:outlook';
/** M8: the weekly drift result (console ML page, Data health). */
export const ML_DRIFT_KEY = 'ml:drift';
/** M8: when the weekly monitoring last ran and from which day logs are still to be counted. */
export const ML_MONITOR_KEY = 'ml:monitor';
export const mlModelKey = (version: string) => `ml:model:${version}`;
/** Models the engine can run today (others in `ml:active` are ignored). */
export const SERVED_MODELS = ['suitability', 'yield'] as const;
export type ServedModel = (typeof SERVED_MODELS)[number];

/** CPU guard: the spec's largest model (300 trees, depth 6, 3 outputs) has ~114k nodes. */
export const MAX_MODEL_NODES = 120_000;
const ACTIVE_TTL_MS = 5 * 60_000;

const activeIndex = z.record(z.string(), z.string().min(1).max(80));

let active: { at: number; map: Partial<Record<ServedModel, string>> } | null = null;
const models = new Map<string, ModelFile | null>();

/** For tests: forget what this isolate cached. */
export function resetModelCache(): void {
  active = null;
  models.clear();
}

export function nodeCount(m: ModelFile): number {
  if (m.kind !== 'trees') return 0;
  let n = 0;
  for (const trees of Object.values(m.outputs)) for (const t of trees) n += t.length;
  return n;
}

async function readActive(env: Env, now: number): Promise<Partial<Record<ServedModel, string>>> {
  if (active && now - active.at < ACTIVE_TTL_MS) return active.map;
  let map: Partial<Record<ServedModel, string>> = {};
  try {
    const parsed = activeIndex.safeParse(await env.KV.get(ML_ACTIVE_KEY, 'json'));
    if (parsed.success) {
      for (const id of SERVED_MODELS) if (parsed.data[id]) map[id] = parsed.data[id];
    }
  } catch {
    map = {};
  }
  active = { at: now, map };
  return map;
}

async function readModel(env: Env, version: string, id: ServedModel): Promise<ModelFile | null> {
  if (models.has(version)) return models.get(version)!;
  let m: ModelFile | null;
  try {
    m = loadModel(await env.KV.get(mlModelKey(version), 'json'));
  } catch {
    m = null;
  }
  // Wrong model id or over the CPU budget: never served.
  if (m && (m.model !== id || m.modelVersion !== version || nodeCount(m) > MAX_MODEL_NODES))
    m = null;
  models.set(version, m);
  return m;
}

/**
 * Active trained models for the engine. A model id whose file is missing or bad is still listed
 * (as `null`), so the engine falls back and `ml_runs` counts `baselineUsed`. Cost: ≤ 1 KV read per
 * 5 minutes for the index, 1 per new model version.
 */
export async function activeModels(
  env: Env,
  now = Date.now(),
): Promise<Partial<Record<ServedModel, ModelFile | null>>> {
  const map = await readActive(env, now);
  const out: Partial<Record<ServedModel, ModelFile | null>> = {};
  for (const id of SERVED_MODELS) {
    const v = map[id];
    if (v) out[id] = await readModel(env, v, id);
  }
  return out;
}
