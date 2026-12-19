import {
  engineInputFromSnapshot,
  loadModel,
  recommend,
  type ContentBundle,
  type EngineInput,
  type EngineOutput,
} from '@anvaddya/shared';
import type { Rec } from './plan';

/** What the engine needs from the cached content bundle (M7): no network, no Firestore reads. */
export interface EngineContent {
  content: EngineInput['content'];
  /** Trained model files that ride in the bundle (never `serverOnly`). */
  models: unknown[];
}

/** From the cached bundle; the mandi medians are in the raw JSON (the shared schema does not list them). */
export function engineContent(bundle: ContentBundle, raw: string): EngineContent {
  let medians: Record<string, unknown> = {};
  try {
    medians =
      (JSON.parse(raw) as { mandis?: { medianRsPerQtlByCrop?: Record<string, unknown> } }).mandis
        ?.medianRsPerQtlByCrop ?? {};
  } catch {
    // An unreadable cache: no medians, the price baseline uses its own fallback.
  }
  return {
    content: {
      crops: bundle.crops ?? [],
      variants: bundle.variants ?? [],
      riskCalendar: bundle.riskCalendar ?? [],
      ...(bundle.compatibility ? { compatibility: bundle.compatibility } : {}),
      ...(bundle.combos ? { combos: bundle.combos } : {}),
      ...(bundle.livestock ? { livestock: bundle.livestock } : {}),
      ...(bundle.rotations ? { rotations: bundle.rotations } : {}),
      medianRsPerQtl: Object.fromEntries(
        Object.entries(medians).filter((e): e is [string, number] => typeof e[1] === 'number'),
      ),
    },
    models: bundle.models ?? [],
  };
}

/**
 * M7: re-runs the plan's engine on the phone with the farmer's own costs, from what the Worker
 * stored with it (`engineInputs`) and the cached bundle. A trained model's recorded outputs replay
 * it exactly; a bundle model is used only for the version the plan names. Null for an older plan
 * without stored inputs, or if anything fails (the screen then shows the stored plan as it is).
 */
export function rescore(
  rec: Rec,
  ec: EngineContent,
  costPerAcreRs?: Record<string, number>,
): EngineOutput | null {
  if (!rec.engineInputs || !ec.content.variants.length) return null;
  const models: EngineInput['models'] = {};
  for (const id of ['suitability', 'yield'] as const) {
    const want = rec.modelVersions?.[id];
    const file = want
      ? ec.models.map((m) => loadModel(m)).find((m) => m?.modelVersion === want)
      : undefined;
    if (file) models[id] = file;
  }
  try {
    return recommend(
      engineInputFromSnapshot(rec.engineInputs, ec.content, {
        models,
        ...(costPerAcreRs ? { costPerAcreRs } : {}),
      }),
    );
  } catch {
    return null;
  }
}

/** The farmer's typed costs: whole rupees above 0; anything else means "use the content figure". */
export function ownCosts(typed: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [variantId, text] of Object.entries(typed)) {
    const n = Number(text.replace(/[^\d]/g, ''));
    if (text.trim() && Number.isFinite(n) && n > 0 && n <= 10_000_000) out[variantId] = n;
  }
  return out;
}

/** IST calendar day of a moment in ms. */
export const istDay = (ms: number) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);
