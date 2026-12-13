import { collection, getDocs, getDocsFromCache, limit, orderBy, query, where } from '@react-native-firebase/firestore';
import { farmerAlert, path, type ContentBundle } from '@anvaddya/shared';
import { fallbackChain } from '@anvaddya/i18n';
import { firestore } from '@/lib/firebase';
import { localName } from '@/features/farm/farm';
import { doneTaskKeys } from '@/features/crops/api';
import { parsePlan, planContent } from '@/features/crops/crop';
import type { ReminderCrop } from './reminders';

/**
 * Running crops with their care templates and done tasks: 1 query + 1 logs query per crop (a
 * farmer has a few). `cacheOnly` reads only the phone's cache (no billed reads; Today uses it).
 */
export async function loadReminderCrops(farmerId: string, bundle: ContentBundle, lang: string, opts: { cacheOnly?: boolean } = {}): Promise<ReminderCrop[]> {
  const snap = await (opts.cacheOnly ? getDocsFromCache : getDocs)(query(collection(firestore(), path.cropPlans(farmerId)), where('status', '==', 'active')));
  const plans = snap.docs.flatMap((d) => parsePlan(d.id, d.data()) ?? []);
  const chain = fallbackChain(lang as Parameters<typeof fallbackChain>[0]);
  return Promise.all(
    plans.flatMap((p) => {
      const pc = planContent(bundle, p.variantId);
      if (!pc) return [];
      const crop = bundle.crops.find((c) => c.id === p.cropId);
      return [
        doneTaskKeys(farmerId, p.id, opts.cacheOnly).then((done) => ({
          planId: p.id,
          sowDate: p.sowDate,
          cropName: crop ? localName(crop.name, chain) : p.cropId,
          template: pc.template,
          done,
        })),
      ];
    }),
  );
}

const alertFields = farmerAlert.pick({ kind: true, title: true, body: true });
export type InboxAlert = ReturnType<typeof alertFields.parse> & { id: string; sentAtMs: number; read: boolean };

/** F40 alerts: the newest 30 (1 query, up to 30 reads). Written by the Worker in later steps. */
export async function loadAlerts(farmerId: string): Promise<InboxAlert[]> {
  const snap = await getDocs(query(collection(firestore(), path.alerts(farmerId)), orderBy('sentAt', 'desc'), limit(30)));
  return snap.docs.flatMap((d) => {
    const raw = d.data() as Record<string, unknown>;
    const r = alertFields.safeParse(raw);
    if (!r.success) return [];
    const ms = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : 0);
    return [{ ...r.data, id: d.id, sentAtMs: ms(raw.sentAt), read: !!raw.readAt }];
  });
}
