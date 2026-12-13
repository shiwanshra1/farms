import AsyncStorage from '@react-native-async-storage/async-storage';
import { getIdToken } from '@react-native-firebase/auth';
import { projectionRes, type CropProjection } from '@anvaddya/shared';
import { auth } from '@/lib/firebase';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
/** UX 1.1 §5.3: cached on the phone for 12 hours. */
export const PROJECTION_TTL_MS = 12 * 3600_000;
const key = (planId: string) => `projection:v1:${planId}`;

/** 'noPrice' = the API has no price for this crop here (409 no_price). */
export class ProjectionError extends Error {
  constructor(readonly kind: 'noPrice' | 'failed') {
    super(kind);
  }
}

/**
 * GET /v1/plans/:planId/projection (D5): phone cache first (12 h), else the Worker; offline, a
 * stale copy is better than nothing. 0 Firestore reads on the phone.
 */
export async function loadProjection(planId: string, now: number = Date.now()): Promise<CropProjection> {
  const raw = await AsyncStorage.getItem(key(planId)).catch(() => null);
  const cached = raw ? (JSON.parse(raw) as { at: number; projection: unknown }) : null;
  const parsedCache = cached ? projectionRes.shape.projection.safeParse(cached.projection) : null;
  if (cached && parsedCache?.success && now - cached.at < PROJECTION_TTL_MS) return parsedCache.data;
  const user = auth().currentUser;
  try {
    if (!user) throw new ProjectionError('failed');
    const res = await fetch(`${API}/v1/plans/${encodeURIComponent(planId)}/projection`, { headers: { authorization: `Bearer ${await getIdToken(user)}` } });
    if (res.status === 409) throw new ProjectionError('noPrice');
    if (!res.ok) throw new ProjectionError('failed');
    const { projection } = projectionRes.parse(await res.json());
    await AsyncStorage.setItem(key(planId), JSON.stringify({ at: now, projection })).catch(() => undefined);
    return projection;
  } catch (e) {
    if (e instanceof ProjectionError && e.kind === 'noPrice') throw e;
    if (parsedCache?.success) return parsedCache.data;
    throw e instanceof ProjectionError ? e : new ProjectionError('failed');
  }
}

/** After the farmer edits costs the cached projection is out of date. */
export async function forgetProjection(planId: string): Promise<void> {
  await AsyncStorage.removeItem(key(planId)).catch(() => undefined);
}
