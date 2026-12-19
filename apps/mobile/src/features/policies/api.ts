import { addDoc, collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp } from '@react-native-firebase/firestore';
import * as Notifications from 'expo-notifications';
import { path, policy } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';
import { settle } from '@/lib/offline';
import { TASK_CHANNEL } from '@/features/alerts/notifications';
import type { PolicyReminder, SavedPolicy } from './policies';

const loose = policy.partial({ createdAt: true, updatedAt: true, schemaVersion: true });

/** My policies: 1 query (≤ 20 docs), cache first offline. */
export async function loadPolicies(farmerId: string): Promise<SavedPolicy[]> {
  const snap = await getDocs(query(collection(firestore(), path.policies(farmerId)), limit(20)));
  return snap.docs.flatMap((d) => {
    const r = loose.safeParse(d.data());
    if (!r.success) return [];
    const { createdAt: _c, updatedAt: _u, schemaVersion: _s, ...rest } = r.data;
    return [{ ...rest, id: d.id }];
  });
}

/** 1 write (queued offline). */
export async function addPolicy(farmerId: string, data: Omit<SavedPolicy, 'id'>): Promise<void> {
  await settle(addDoc(collection(firestore(), path.policies(farmerId)), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: 1 }));
}

/** 1 delete. */
export async function removePolicy(farmerId: string, id: string): Promise<void> {
  await settle(deleteDoc(doc(firestore(), path.policy(farmerId, id))));
}

/** Replaces the phone's policy reminders (task reminders are left alone). */
export async function syncPolicyReminders(reminders: PolicyReminder[], text: (r: PolicyReminder) => { title: string; body: string }): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => (n.content.data as { kind?: string } | undefined)?.kind === 'policy').map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  for (const r of reminders) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { ...text(r), data: { kind: 'policy', policyId: r.policyId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.fireAt, channelId: TASK_CHANNEL },
    });
  }
}
