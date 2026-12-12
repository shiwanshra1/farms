import { doc, getDoc, serverTimestamp, writeBatch } from '@react-native-firebase/firestore';
import { path, type Channel } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';
import type { FarmerInfo, historyDocs, plotDoc } from './farm';

/** 1 read (served from the phone's cache when offline): the farmer's state, district and zone. */
export async function farmerInfo(farmerId: string): Promise<FarmerInfo | null> {
  const d = (await getDoc(doc(firestore(), path.farmer(farmerId)))).data();
  if (!d || typeof d.stateId !== 'string' || typeof d.districtId !== 'string') return null;
  return { stateId: d.stateId, districtId: d.districtId, ...(typeof d.zoneId === 'string' ? { zoneId: d.zoneId } : {}) };
}

export interface FarmWrite {
  plots: { id: string; data: ReturnType<typeof plotDoc> }[];
  history: ReturnType<typeof historyDocs>;
  /** Left out when plots are added later: the farmer's channels stay as they are. */
  channels?: Channel[];
}

/**
 * Writes every plot, the history entries and the alert channels in one batch: plots + history
 * (+ 1 for channels) writes. Firestore applies it to the phone's cache at once and sends it when online, so this
 * works offline. Resolves `queued` if the server has not confirmed within `waitMs`; the returned
 * `synced` promise settles when it does.
 */
export function saveFarm(farmerId: string, w: FarmWrite, waitMs = 2500): { synced: Promise<void>; settled: Promise<'synced' | 'queued'> } {
  const db = firestore();
  const batch = writeBatch(db);
  const meta = { createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  for (const p of w.plots) batch.set(doc(db, path.plot(farmerId, p.id)), { ...p.data, ...meta });
  for (const h of w.history) batch.set(doc(db, `${path.history(farmerId)}/${h.id}`), { ...h.data, ...meta });
  if (w.channels) batch.update(doc(db, path.farmer(farmerId)), { channels: w.channels, updatedAt: serverTimestamp() });
  const synced = batch.commit();
  const settled = Promise.race([
    synced.then(() => 'synced' as const),
    new Promise<'queued'>((r) => setTimeout(() => r('queued'), waitMs)),
  ]);
  return { synced, settled };
}
