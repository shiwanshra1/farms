import { loadSettings } from '@/features/settings/settings';
import { useCallback, useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { fallbackChain } from '@anvaddya/i18n';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { istToday } from '@/features/plan/plan';
import { useT } from '@/i18n/context';
import { loadReminderCrops } from './api';
import { ensurePermission, planOf, setForegroundHandler, syncTaskReminders } from './notifications';
import { taskReminders } from './reminders';
import { startPush, type PushData } from './push';

let runner: (() => Promise<void>) | null = null;
/** Call after anything that changes tasks (I did it, a new crop, Start season). */
/** A tapped risk alert opens its detail (F11), or the inbox when the alert id is missing. */
function openRisk(d: PushData | undefined): void {
  if (d?.alertId) router.push({ pathname: '/alert/[id]', params: { id: d.alertId } });
  else router.push('/inbox');
}

export function requestReminderSync(): void {
  void runner?.().catch(() => undefined);
}

/**
 * Keeps the phone's 07:00 task reminders in step with the running crops (TRD §11) and opens the
 * crop when one is tapped. Runs on sign-in, language change and `requestReminderSync()`.
 * Cost: the reads of `loadReminderCrops` (served from cache offline); no listeners.
 */
export function RemindersSync() {
  const { t, lang, ready } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const busy = useRef(false);
  const again = useRef(false);

  const sync = useCallback(async () => {
    // Wait for the saved language, or the first reminders come out in the default one.
    if (!user || !ready) return;
    if (busy.current) {
      // A change arrived mid-sync: run once more when this one ends, never drop it.
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const farmerId = await currentFarmerId(user);
      if (!farmerId || !(await ensurePermission())) return;
      const { bundle } = await loadContent();
      const crops = await loadReminderCrops(farmerId, bundle, lang);
      const chain = fallbackChain(lang);
      await syncTaskReminders(
        taskReminders(crops, new Date(), istToday(), (await loadSettings()).reminderHour),
        (r) => ({
          title: t('alerts.notifyTitle', {
            crop: r.cropName,
            task: localName(r.task.title, chain),
          }),
          body: t('alerts.notifyBody'),
        }),
      );
    } finally {
      busy.current = false;
    }
    if (again.current) {
      again.current = false;
      await runner?.();
    }
    // Only a new sign-in or language should give a new runner; the user object changes on token refresh.
  }, [uid, lang, ready]);

  useEffect(() => {
    runner = sync;
    void sync().catch(() => undefined);
    return () => {
      if (runner === sync) runner = null;
    };
  }, [sync]);

  // Tapping a reminder opens its crop, also when it started the app.
  useEffect(() => {
    setForegroundHandler();
    const open = (r: Notifications.NotificationResponse | null) => {
      const planId = planOf(r);
      if (planId) router.push({ pathname: '/crop/[planId]', params: { planId } });
      else if ((r?.notification.request.content.data as PushData | undefined)?.kind === 'risk')
        openRisk(r?.notification.request.content.data as PushData);
    };
    void Notifications.getLastNotificationResponseAsync().then(open);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  // B8: weather and crop alerts by push; a tapped alert opens its detail.
  useEffect(() => {
    if (!user) return;
    return startPush(user, (d) => {
      if (d.kind === 'risk') openRisk(d);
      // A27/A28: a job offer opens partner jobs; a booking update opens that booking.
      else if (d.kind === 'job_offer') router.push('/partner');
      else if (d.kind === 'booking' && d.bookingId) router.push({ pathname: '/booking/[id]', params: { id: d.bookingId } });
      // A31: a new order offer or an order update opens that order.
      // A33: someone asked about my land, or the owner said yes: open Land.
      else if (d.kind === 'land_interest') router.push('/land');
      else if ((d.kind === 'order_offer' || d.kind === 'order') && d.orderId) router.push({ pathname: '/market/order/[id]', params: { id: d.orderId } });
    });
    // Re-register only for a new sign-in; the user object changes on token refresh.
  }, [uid]);

  return null;
}
