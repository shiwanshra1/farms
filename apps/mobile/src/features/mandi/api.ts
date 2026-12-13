import { z } from 'zod';
import { mandiCompareRes, mandiForecastRes, mandiLatestRes, mandiMarketsRes } from '@anvaddya/shared';
import { getIdToken } from '@react-native-firebase/auth';
import { auth } from '@/lib/firebase';
import { farmerPlace } from '@/features/profile/api';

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

/** The farmer's district (cached profile first). */
export async function farmerDistrict(farmerId: string): Promise<string | null> {
  return (await farmerPlace(farmerId)).districtId;
}

/** UX 1.1 §5.4: mandis in the district that reported in the last 30 days. 0 Firestore reads. */
export const loadMarkets = (district: string) => call(`${API}/v1/mandi/markets?${new URLSearchParams({ district })}`, mandiMarketsRes);

/** UX 1.1 §5.4: every commodity at one mandi (default: the district's latest), with the 14-day change. */
export const loadLatest = (district: string, market?: string) =>
  call(`${API}/v1/mandi?${new URLSearchParams({ district, ...(market ? { market } : {}) })}`, mandiLatestRes);

/** UX 1.1 §5.5: history + forecast band; `day` = 90 days + the 30-day "Estimate". */
export const loadForecast = (district: string, commodity: string, granularity: 'month' | 'day', market?: string) =>
  call(`${API}/v1/mandi/forecast?${new URLSearchParams({ district, commodity, granularity, ...(market ? { market } : {}) })}`, mandiForecastRes);

/** UX 1.1 §5.5: the district's mandis and the 3 best in the state, same commodity. */
export const loadCompare = (district: string, commodity: string) => call(`${API}/v1/mandi/compare?${new URLSearchParams({ district, commodity })}`, mandiCompareRes);
