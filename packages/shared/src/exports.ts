import type { ContentBundle } from './content';
import type { EngineSnapshot } from './engine/snapshot';
import { suitabilityBaseline } from './ml/baselines';

/**
 * A32 "Your land suits this" (§9.4): the best M-SUIT (0–1) of a crop over the farmer's fields, from
 * the inputs each field's last plan was made from (no reads, no network). For each field, every
 * variant of the crop in that field's agro region is scored at the start of its own sowing window
 * (in the plan's year), so an export crop of another season still gets a fair score.
 * Null when no field has plan inputs or the crop has no variant in their regions.
 */
export function exportSuit(cropId: string, fields: EngineSnapshot[], content: Pick<ContentBundle, 'crops' | 'variants'>): number | null {
  const crop = content.crops.find((c) => c.id === cropId);
  if (!crop) return null;
  let best: number | null = null;
  for (const f of fields) {
    const year = f.targetSowDate.slice(0, 4);
    for (const variant of content.variants.filter((v) => v.cropId === cropId && v.agroRegionId === f.plot.agroRegionId)) {
      const p = suitabilityBaseline({
        crop,
        variant,
        plot: { soilType: f.plot.soilType, waterSources: f.plot.waterSources, ...(f.plot.floodProne !== undefined ? { floodProne: f.plot.floodProne } : {}) },
        targetSowDate: `${year}-${variant.sowingWindow.from}`,
        ...(f.cell ? { cell: f.cell } : {}),
      });
      if (best === null || p.value > best) best = p.value;
    }
  }
  return best;
}

/** The badge rule: shown only when the score reaches the content threshold. */
export const landSuits = (score: number | null, threshold: number): boolean => score !== null && score >= threshold;
