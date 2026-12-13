import { doc, getDoc, getDocFromCache, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { path } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';
import type { farmerDoc } from './profile';

/** 1 write: farmers/{farmerId}. */
export async function saveFarmer(farmerId: string, data: ReturnType<typeof farmerDoc>): Promise<void> {
  await setDoc(doc(firestore(), path.farmer(farmerId)), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/** 1 read. Used once per device; afterwards a flag on the phone answers. Returns the state, or null. */
export async function farmerState(farmerId: string): Promise<string | null> {
  const snap = await getDoc(doc(firestore(), path.farmer(farmerId)));
  if (!snap.exists()) return null;
  const state: unknown = snap.data()?.stateId;
  return typeof state === 'string' ? state : '';
}

/** The farmer's state and district: from the cached profile (no billed read), else 1 read. */
export async function farmerPlace(farmerId: string): Promise<{ stateId: string | null; districtId: string | null }> {
  const ref = doc(firestore(), path.farmer(farmerId));
  const pick = (d: unknown) => {
    const v = (d ?? {}) as { stateId?: unknown; districtId?: unknown };
    return { stateId: typeof v.stateId === 'string' ? v.stateId : null, districtId: typeof v.districtId === 'string' ? v.districtId : null };
  };
  try {
    const cached = pick((await getDocFromCache(ref)).data());
    if (cached.stateId) return cached;
  } catch {
    // Not in the cache yet.
  }
  return pick((await getDoc(ref)).data());
}
