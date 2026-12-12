import { getAccessToken, type ServiceAccount, type TokenCache } from './google';

/** Sends one push through FCM HTTP v1. Free on Spark. */
export async function sendPush(
  sa: ServiceAccount,
  msg: { token: string; title: string; body: string; data?: Record<string, string> },
  cache?: TokenCache,
): Promise<boolean> {
  const access = await getAccessToken(sa, cache);
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      message: {
        token: msg.token,
        notification: { title: msg.title, body: msg.body },
        data: msg.data ?? {},
        android: { priority: 'high', notification: { channel_id: 'alerts' } },
      },
    }),
  });
  return res.ok;
}
