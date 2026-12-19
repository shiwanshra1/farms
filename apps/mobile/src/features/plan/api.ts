import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from '@react-native-firebase/firestore';
import { getIdToken, type User } from '@react-native-firebase/auth';
import { col, path } from '@anvaddya/shared';
import { z } from 'zod';
import { firestore } from '@/lib/firebase';
import { newest, parseRec, type CropPlanDoc, type Rec } from './plan';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

/** The B5 route's answer (its schema moves to packages/shared with the founder's OK). */
const planRes = z.object({ id: z.string(), status: z.string() });

/** F15 Ask for a plan: POST /v1/plans/request. The Worker runs the engine and stores a draft. */
export async function requestPlan(user: User, plotId: string, named?: string, targetSowDate?: string): Promise<string> {
  const token = await getIdToken(user);
  const res = await fetch(`${API}/v1/plans/request`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    // A25: Plan next season sends the next season's first sowing day.
    body: JSON.stringify({ plotId, ...(named ? { named } : {}), ...(targetSowDate ? { targetSowDate } : {}) }),
  });
  if (!res.ok) throw new Error(`plans/request ${res.status}`);
  return planRes.parse(await res.json()).id;
}

/** F15: the plot's newest recommendation. One read per recommendation of this plot (a few a year). */
export async function latestRec(farmerId: string, plotId: string): Promise<Rec | null> {
  const snap = await getDocs(
    query(collection(firestore(), col.recommendations), where('farmerId', '==', farmerId), where('plotId', '==', plotId)),
  );
  return newest(
    snap.docs.flatMap((d) => {
      const data = d.data() as Record<string, unknown>;
      const created = data.createdAt as { toMillis?: () => number } | string | undefined;
      const ms = typeof created === 'string' ? Date.parse(created) : (created?.toMillis?.() ?? 0);
      const r = parseRec(d.id, data, ms);
      return r ? [r] : [];
    }),
  );
}

/** F17 Start: one batch, one write per crop; queued when offline. */
export function saveCropPlans(farmerId: string, plans: CropPlanDoc[]): Promise<void> {
  const db = firestore();
  const batch = writeBatch(db);
  for (const p of plans) {
    batch.set(doc(collection(db, path.cropPlans(farmerId))), { ...p, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  return batch.commit();
}
