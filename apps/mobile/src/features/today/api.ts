import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { doc, getDoc, getDocFromCache, onSnapshot, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { farmerAlert, homeDoc, path, type FarmerAlert, type HomeDoc } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';
import { addDays, istToday } from '@/features/plan/plan';
import { fireAtIST } from '@/features/alerts/reminders';
import { requestHomeRebuild } from '@/features/home/api';

export interface HomeState {
  home: HomeDoc | null;
  /** True while the data shown came from the phone's cache (offline or not yet confirmed). */
  fromCache: boolean;
  loading: boolean;
}

/**
 * F10: the farmer's own `home` doc, the one listener Today may hold (TRD §7.3): 1 read on open,
 * 1 per rebuild. Offline it serves the cached copy with `fromCache`.
 */
/** Farmers whose missing home doc was already asked for in this session. */
const rebuildAsked = new Set<string>();

export function useHome(farmerId: string | null): HomeState {
  const [state, setState] = useState<HomeState>({ home: null, fromCache: false, loading: true });
  useEffect(() => {
    if (!farmerId) return;
    return onSnapshot(
      doc(firestore(), path.home(farmerId)),
      { includeMetadataChanges: true },
      (snap) => {
        const r = snap.exists() ? homeDoc.safeParse(snap.data()) : null;
        setState({ home: r?.success ? r.data : null, fromCache: snap.metadata.fromCache, loading: false });
        // A17: the server says there is no home doc yet (new farmer, or onboarded offline): ask for
        // one now instead of waiting for the daily build; this listener then shows it. Once per session.
        if (!snap.exists() && !snap.metadata.fromCache && !rebuildAsked.has(farmerId)) {
          rebuildAsked.add(farmerId);
          void requestHomeRebuild(farmerId);
        }
      },
      () => setState((s) => ({ ...s, loading: false })),
    );
  }, [farmerId]);
  return state;
}

/** The farmer's first name from the cache (filled by onboarding and My Farm): no billed read. */
export async function cachedFirstName(farmerId: string): Promise<string | null> {
  try {
    const snap = await getDocFromCache(doc(firestore(), path.farmer(farmerId)));
    const name = (snap.data() as { name?: unknown } | undefined)?.name;
    return typeof name === 'string' && name.trim() ? name.trim().split(/\s+/)[0]! : null;
  } catch {
    return null;
  }
}

/** F11: one alert (1 read). */
export async function loadAlert(farmerId: string, alertId: string): Promise<FarmerAlert | null> {
  const snap = await getDoc(doc(firestore(), `${path.alerts(farmerId)}/${alertId}`));
  if (!snap.exists()) return null;
  const r = farmerAlert.safeParse(snap.data());
  return r.success ? r.data : null;
}

/** Records what the farmer did with an alert (1 write; the rules allow only these fields). */
export function markAlert(farmerId: string, alertId: string, action: 'done' | 'book' | 'call'): Promise<void> {
  const now = serverTimestamp();
  return setDoc(doc(firestore(), `${path.alerts(farmerId)}/${alertId}`), { readAt: now, actedAt: now, action, updatedAt: now }, { merge: true });
}

const ACTED = 'anvaddya.today.actedAlerts';

/** Alerts the farmer marked done on this phone, so Today hides them before the next rebuild. */
export async function actedAlerts(): Promise<Set<string>> {
  try {
    return new Set(JSON.parse((await AsyncStorage.getItem(ACTED)) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export async function rememberActed(alertId: string): Promise<void> {
  const set = await actedAlerts();
  set.add(alertId);
  await AsyncStorage.setItem(ACTED, JSON.stringify([...set].slice(-50)));
}

export const ALERT_CHANNEL = 'alerts';

/** "Remind me tomorrow": a local notification at 07:00 IST tomorrow; tapping it opens the alert. */
export async function remindTomorrow(alertId: string, title: string, body: string, today = istToday()): Promise<Date> {
  const at = fireAtIST(addDays(today, 1));
  await Notifications.scheduleNotificationAsync({
    identifier: `alert:${alertId}`,
    content: { title, body, data: { kind: 'risk', alertId } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: ALERT_CHANNEL },
  });
  return at;
}
