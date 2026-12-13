import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Reminder } from './reminders';

export const TASK_CHANNEL = 'tasks';
export interface TaskNotificationData {
  kind: 'task';
  planId: string;
  taskId: string;
  [key: string]: unknown;
}

/** Show reminders while the app is open too. */
export function setForegroundHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

/** Android 13+ asks once; returns whether reminders can show. */
export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(TASK_CHANNEL, { name: 'Crop tasks', importance: Notifications.AndroidImportance.HIGH });
  }
  const now = await Notifications.getPermissionsAsync();
  if (now.granted) return true;
  if (!now.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Replaces every scheduled task reminder with `reminders` (other notifications are left alone).
 * `text` builds the words in the farmer's language at scheduling time.
 */
export async function syncTaskReminders(reminders: Reminder[], text: (r: Reminder) => { title: string; body: string }): Promise<number> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as Partial<TaskNotificationData> | undefined)?.kind === 'task')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  for (const r of reminders) {
    const data: TaskNotificationData = { kind: 'task', planId: r.planId, taskId: r.taskId };
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { ...text(r), data },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.fireAt, channelId: TASK_CHANNEL },
    });
  }
  return reminders.length;
}

/** The plan a tapped task notification belongs to, if it is one. */
export function planOf(response: Notifications.NotificationResponse | null | undefined): string | null {
  const d = response?.notification.request.content.data as Partial<TaskNotificationData> | undefined;
  return d?.kind === 'task' && typeof d.planId === 'string' ? d.planId : null;
}
