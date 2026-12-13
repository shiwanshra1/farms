import { z } from 'zod';
import { getIdToken } from '@react-native-firebase/auth';
import { doc, getDoc, getDocFromCache } from '@react-native-firebase/firestore';
import { path } from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

/**
 * Responses of GET /v1/mandi and /v1/mandi/trend (B9). They mirror the schemas proposed for
 * packages/shared/src/api.ts (kept in apps/api until the founder moves them); move to shared then.
 */
export const mandiRes = z.object({
  district: z.string(),
  commodity: z.string(),
  markets: z.array(z.object({ market: z.string(), date: z.string(), min: z.number().nullable(), max: z.number().nullable(), modal: z.number(), varieties: z.number() })),
});
export type MandiRes = z.infer<typeof mandiRes>;
export const trendRes = z.object({
  market: z.string(),
  commodity: z.string(),
  series: z.array(z.object({ month: z.string(), median: z.number(), days: z.number() })),
  expected: z.object({ month: z.string(), median: z.number(), low: z.number(), high: z.number(), years: z.number() }).nullable(),
  direction: z.enum(['up', 'down', 'flat']).nullable(),
  changePct: z.number().nullable(),
});
export type TrendRes = z.infer<typeof trendRes>;

/** "unknown" = the API has no Agmarknet name for this crop (400 unknown_commodity). */
export class MandiError extends Error {
  constructor(readonly kind: 'unknown' | 'failed') {
    super(kind);
  }
}

async function call<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  const user = auth().currentUser;
  if (!user) throw new MandiError('failed');
  const res = await fetch(url, { headers: { authorization: `Bearer ${await getIdToken(user)}` } });
  if (res.status === 400) throw new MandiError('unknown');
  if (!res.ok) throw new MandiError('failed');
  return schema.parse(await res.json());
}

/** F31: latest prices at the district's 3 nearest mandis (D1 on the Worker; no Firestore reads). */
export const loadPrices = (district: string, commodity: string) =>
  call(`${API}/v1/mandi?${new URLSearchParams({ district, commodity })}`, mandiRes);

/** F32: monthly medians for 3 seasons, the expected range for this month and the recent direction. */
export const loadTrend = (market: string, commodity: string) =>
  call(`${API}/v1/mandi/trend?${new URLSearchParams({ market, commodity })}`, trendRes);

/** The farmer's district: from the cached profile (no billed read), else 1 read. */
export async function farmerDistrict(farmerId: string): Promise<string | null> {
  const ref = doc(firestore(), path.farmer(farmerId));
  const pick = (d: unknown) => {
    const v = (d as { districtId?: unknown } | undefined)?.districtId;
    return typeof v === 'string' ? v : null;
  };
  try {
    const cached = pick((await getDocFromCache(ref)).data());
    if (cached) return cached;
  } catch {
    // Not in the cache yet.
  }
  return pick((await getDoc(ref)).data());
}
