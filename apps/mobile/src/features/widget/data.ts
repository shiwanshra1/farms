import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CropHealth } from '@anvaddya/shared';
import type { SkyState } from '@/components/SkyScene';

/**
 * What the home-screen widget shows, saved on this phone only (AsyncStorage) whenever Home has
 * its data: no extra Firestore reads, nothing leaves the device. Strings are already in the
 * farmer's language. Cleared on sign out.
 */
export interface WidgetCrop {
  /** "Wheat · Day 9" */
  title: string;
  /** "Health 92 · Good", or null. */
  health: string | null;
  healthBand: CropHealth['band'] | null;
  grownPct: number;
  stageArt?: string;
}
export interface WidgetData {
  crops: WidgetCrop[];
  sky: SkyState;
  /** "10°", "9 km/h", "88%", "0%"; null without current weather. */
  weather: { temp: string; wind: string; humidity: string; rain: string } | null;
  /** Shown when there is no crop yet, and on the ‹ › buttons for screen readers. */
  words: { empty: string; prev: string; next: string };
  savedAt: string;
}

const KEY = 'widget:v1';
const INDEX = 'widget:index';

export async function saveWidgetData(d: WidgetData): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(d));
}
export async function loadWidgetData(): Promise<WidgetData | null> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WidgetData;
  } catch {
    return null;
  }
}
export async function clearWidgetData(): Promise<void> {
  await AsyncStorage.multiRemove([KEY, INDEX]);
}
export async function loadIndex(): Promise<number> {
  return Number((await AsyncStorage.getItem(INDEX).catch(() => null)) ?? 0) || 0;
}
export async function saveIndex(i: number): Promise<void> {
  await AsyncStorage.setItem(INDEX, String(i));
}

/** ‹ › wrap around the list. */
export const step = (index: number, delta: number, count: number) => (count ? (((index + delta) % count) + count) % count : 0);
