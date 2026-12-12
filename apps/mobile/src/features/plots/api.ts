import { collection, getDocs, limit, query } from '@react-native-firebase/firestore';
import { path } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';

/** 1 read (limit 1): does this farmer have any saved plot? Used once per device. */
export async function hasSavedPlots(farmerId: string): Promise<boolean> {
  return !(await getDocs(query(collection(firestore(), path.plots(farmerId)), limit(1)))).empty;
}
