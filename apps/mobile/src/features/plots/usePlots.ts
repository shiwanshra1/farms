import { useCallback, useState } from 'react';
import type { Crop } from '@anvaddya/shared';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { activeCropsByPlot, loadPlots, type RunningCrop, type SavedPlot } from './api';

export interface FarmData {
  farmerId: string;
  plots: SavedPlot[];
  crops: Record<string, RunningCrop[]>;
  cropInfo: Crop[];
}

/** The farmer's plots, running crops and crop names (bundle). The screen calls `reload` on focus. */
export function usePlots() {
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [data, setData] = useState<FarmData | null>(null);
  const [failed, setFailed] = useState(false);

  const uid = user?.uid;
  const reload = useCallback(async () => {
    const u = user;
    if (!u) return;
    setFailed(false);
    try {
      const farmerId = await currentFarmerId(u);
      if (!farmerId) throw new Error('no farmer');
      const [plots, crops, content] = await Promise.all([loadPlots(farmerId), activeCropsByPlot(farmerId), loadContent()]);
      setData({ farmerId, plots, crops, cropInfo: content.bundle.crops });
    } catch {
      setFailed(true);
    }
    // Only a new sign-in should give a new loader; the user object changes on every token refresh.
  }, [uid]);

  return { data, failed, reload, setData };
}
