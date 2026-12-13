import { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { actedAlerts } from '@/features/today/api';

/**
 * U3 bell badge with no extra Firestore reads (no listener on the alerts list, TRD §7.3): an alert
 * counts as new until the farmer opens the inbox (which loads it anyway) or acts on it. The newest
 * alert arrives in the home doc (`home.topAlert`), which Home already reads.
 */
const SEEN = 'anvaddya.inbox.seen';

async function seenIds(): Promise<Set<string>> {
  try {
    return new Set(JSON.parse((await AsyncStorage.getItem(SEEN)) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** The inbox calls this with every alert it showed. */
export async function markSeen(ids: string[]): Promise<void> {
  const set = await seenIds();
  for (const id of ids) set.add(id);
  await AsyncStorage.setItem(SEEN, JSON.stringify([...set].slice(-100)));
}

export async function unreadCount(topAlertId: string | undefined): Promise<number> {
  if (!topAlertId) return 0;
  const [seen, acted] = await Promise.all([seenIds(), actedAlerts()]);
  return seen.has(topAlertId) || acted.has(topAlertId) ? 0 : 1;
}

/** Re-counts whenever the screen comes back into view (e.g. after the inbox). */
export function useUnreadCount(topAlertId: string | undefined): number {
  const [n, setN] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void unreadCount(topAlertId).then((v) => live && setN(v));
      return () => {
        live = false;
      };
    }, [topAlertId]),
  );
  return n;
}
