import type { EngineSnapshot } from '@anvaddya/shared';
import { latestRec } from '@/features/plan/api';
import { loadPlots } from '@/features/plots/api';

/**
 * A32: the inputs each field's newest plan was made from (soil, water, region, public cell data),
 * for the on-phone M-SUIT badge. Cost: 1 plots query + 1 recommendations query per field (cached
 * after the Plan screen); fields without a plan are left out.
 */
export async function loadFieldInputs(farmerId: string): Promise<EngineSnapshot[]> {
  const plots = await loadPlots(farmerId);
  const recs = await Promise.all(plots.map((p) => latestRec(farmerId, p.id).catch(() => null)));
  return recs.flatMap((r) => (r?.engineInputs ? [r.engineInputs] : []));
}
