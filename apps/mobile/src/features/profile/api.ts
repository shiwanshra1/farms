import { doc, getDoc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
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

/** 1 read. Used once per device; afterwards a flag on the phone answers. */
export async function hasFarmerProfile(farmerId: string): Promise<boolean> {
  return (await getDoc(doc(firestore(), path.farmer(farmerId)))).exists();
}
