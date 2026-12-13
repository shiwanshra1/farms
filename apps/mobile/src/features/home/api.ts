import { getIdToken } from '@react-native-firebase/auth';
import { auth } from '@/lib/firebase';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

/**
 * B10: asks the API to rebuild home/{farmerId} after this phone started a crop, so Today shows it
 * before tomorrow's pass. Call it once the crop write reached the server. Best effort: a failure
 * only means Today catches up at the next pass. Cost: server-side only.
 */
export async function requestHomeRebuild(farmerId: string): Promise<void> {
  try {
    const user = auth().currentUser;
    if (!user) return;
    const token = await getIdToken(user);
    await fetch(`${API}/v1/home/rebuild/${encodeURIComponent(farmerId)}`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  } catch {
    // Offline or the API is down: the daily pass rebuilds it.
  }
}
