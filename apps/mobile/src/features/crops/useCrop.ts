import { useCallback, useState } from 'react';
import type { CareTemplate, CropRegionVariant } from '@anvaddya/shared';
import { fallbackChain } from '@anvaddya/i18n';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { useT } from '@/i18n/context';
import { doneTaskKeys, loadPlan, saveTaskDone } from './api';
import { planContent, taskDoneLog, type SavedPlan } from './crop';
import { istToday } from '@/features/plan/plan';
import { requestReminderSync } from '@/features/alerts/RemindersSync';

export interface CropData {
  farmerId: string;
  plan: SavedPlan;
  variant: CropRegionVariant;
  template: CareTemplate;
  cropName: string;
  done: Set<string>;
}

const SAVE_WAIT_MS = 2500;

/** F19/F20 data: the plan (1 read), its done tasks (1 query) and the bundle (cache). */
export function useCrop(planId: string | undefined) {
  const { lang } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [data, setData] = useState<CropData | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!user || !planId) return;
    setFailed(false);
    try {
      const farmerId = await currentFarmerId(user);
      if (!farmerId) throw new Error('no farmer');
      const [plan, done, content] = await Promise.all([loadPlan(farmerId, planId), doneTaskKeys(farmerId, planId), loadContent()]);
      const pc = plan ? planContent(content.bundle, plan.variantId) : null;
      if (!plan || !pc) throw new Error('no plan');
      const crop = content.bundle.crops.find((c) => c.id === plan.cropId);
      setData({ farmerId, plan, ...pc, cropName: crop ? localName(crop.name, fallbackChain(lang)) : plan.cropId, done });
    } catch {
      setFailed(true);
    }
    // Only a new sign-in or plan should give a new loader; the user object changes on token refresh.
  }, [uid, planId, lang]);

  /** "I did it": one `task_done` log. Marked done at once; offline it is queued. */
  const markDone = useCallback(
    async (taskKey: string): Promise<boolean> => {
      if (!data || data.done.has(taskKey)) return true;
      setSaving(taskKey);
      setProblem(null);
      try {
        const { written } = saveTaskDone(data.farmerId, taskDoneLog(data.plan, taskKey, istToday()));
        written.catch(() => undefined);
        await Promise.race([written, new Promise((r) => setTimeout(r, SAVE_WAIT_MS))]);
        setData((d) => (d ? { ...d, done: new Set([...d.done, taskKey]) } : d));
        requestReminderSync();
        return true;
      } catch {
        setProblem(taskKey);
        return false;
      } finally {
        setSaving(null);
      }
    },
    [data],
  );

  return { data, failed, reload, markDone, saving, problem };
}
