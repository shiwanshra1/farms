import AsyncStorage from '@react-native-async-storage/async-storage';
import { contentBundle, type ContentBundle } from '@anvaddya/shared';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
const CACHE_KEY = 'anvaddya.content.bundle';

export interface ContentResult {
  bundle: ContentBundle;
  /** 'network' = new version downloaded; 'cache' = server said not modified, or offline. */
  from: 'network' | 'cache';
  /** The bundle JSON as served, for fields the shared schema does not list yet (e.g. districtSoil). */
  raw: string;
}

async function cached(): Promise<{ raw: string; bundle: ContentBundle } | null> {
  const raw = await AsyncStorage.getItem(CACHE_KEY);
  if (!raw) return null;
  const parsed = contentBundle.safeParse(JSON.parse(raw));
  return parsed.success ? { raw, bundle: parsed.data } : null;
}

/**
 * Gets the content bundle (crops, care plans, schemes…): zero Firestore reads.
 * Sends the cached version as If-None-Match, so an unchanged bundle is a tiny 304.
 * Offline or on a server error, the cached copy is used.
 */
export async function loadContent(fetchImpl: typeof fetch = fetch): Promise<ContentResult> {
  const have = await cached();
  try {
    const res = await fetchImpl(`${API}/v1/content/bundle`, {
      headers: have ? { 'if-none-match': `"${have.bundle.version}"` } : {},
    });
    if (res.status === 304 && have) return { bundle: have.bundle, from: 'cache', raw: have.raw };
    if (!res.ok) throw new Error(`content ${res.status}`);
    const raw = await res.text();
    const bundle = contentBundle.parse(JSON.parse(raw));
    await AsyncStorage.setItem(CACHE_KEY, raw);
    return { bundle, from: 'network', raw };
  } catch (e) {
    if (have) return { bundle: have.bundle, from: 'cache', raw: have.raw };
    throw e;
  }
}
