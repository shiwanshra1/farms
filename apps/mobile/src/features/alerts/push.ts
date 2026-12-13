import { getIdToken, type User } from '@react-native-firebase/auth';
import { getInitialNotification, getMessaging, getToken, onMessage, onNotificationOpenedApp, onTokenRefresh } from '@react-native-firebase/messaging';
import * as Notifications from 'expo-notifications';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

/** Android channel the Worker's FCM messages use (`packages/server` fcm.ts). */
export const ALERT_CHANNEL = 'alerts';

/** POST /v1/auth/push-token (B8): the Worker keeps the newest 3 on users/{uid}. */
export async function registerPushToken(user: User, token: string): Promise<void> {
  const id = await getIdToken(user);
  const res = await fetch(`${API}/v1/auth/push-token`, {
    method: 'POST',
    headers: { authorization: `Bearer ${id}`, 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) throw new Error(`push-token ${res.status}`);
}

export type PushData = { kind?: string; riskEventId?: string; alertId?: string; id?: string };

/**
 * Registers this phone for alert pushes and routes taps. `open` gets the message data.
 * Returns an unsubscribe. A push that arrives while the app is open is shown as a local notification.
 */
export function startPush(user: User, open: (data: PushData) => void): () => void {
  const m = getMessaging();
  const register = (t: string) => void registerPushToken(user, t).catch(() => undefined);
  void Notifications.setNotificationChannelAsync(ALERT_CHANNEL, { name: 'Weather and crop alerts', importance: Notifications.AndroidImportance.HIGH }).catch(() => undefined);
  void getToken(m).then(register, () => undefined);
  const offRefresh = onTokenRefresh(m, register);
  const offMessage = onMessage(m, (msg) => {
    const n = msg.notification;
    if (!n?.title) return;
    void Notifications.scheduleNotificationAsync({
      content: { title: n.title, body: n.body ?? '', data: { ...(msg.data ?? {}), kind: String(msg.data?.kind ?? 'push') } },
      trigger: { channelId: ALERT_CHANNEL },
    });
  });
  const offOpened = onNotificationOpenedApp(m, (msg) => open((msg.data ?? {}) as PushData));
  void getInitialNotification(m).then((msg) => msg && open((msg.data ?? {}) as PushData));
  return () => {
    offRefresh();
    offMessage();
    offOpened();
  };
}
