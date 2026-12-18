import { useCallback, useState } from 'react';
import type { ContentBundle } from '@anvaddya/shared';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { loadPlots, type SavedPlot } from '@/features/plots/api';
import { latestRec } from './api';
import type { Rec } from './plan';
import { engineContent, type EngineContent } from './rescore';

export interface PlanData {
  farmerId: string;
  plot: SavedPlot;
  rec: Rec | null;
  bundle: ContentBundle;
  /** M7: the engine's content from the cached bundle, for re-scoring on the phone. */
  engine: EngineContent;
}

/** F15–F17 data: the plot, its newest recommendation and the bundle. The screen reloads on focus. */
export function usePlan(plotId: string | undefined) {
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [data, setData] = useState<PlanData | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!user || !plotId) return;
    setFailed(false);
    try {
      const farmerId = await currentFarmerId(user);
      if (!farmerId) throw new Error('no farmer');
      const [plots, rec, content] = await Promise.all([
        loadPlots(farmerId),
        latestRec(farmerId, plotId),
        loadContent(),
      ]);
      const plot = plots.find((p) => p.id === plotId);
      if (!plot) throw new Error('no plot');
      setData({
        farmerId,
        plot,
        rec,
        bundle: content.bundle,
        engine: engineContent(content.bundle, content.raw),
      });
    } catch {
      setFailed(true);
    }
    // Only a new sign-in or plot should give a new loader; the user object changes on token refresh.
  }, [uid, plotId]);

  return { data, failed, reload, user };
}
