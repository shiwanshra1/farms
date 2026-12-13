import { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { istToday } from '@/features/plan/plan';
import { loadAlerts, loadReminderCrops, type InboxAlert } from '@/features/alerts/api';
import { inboxTasks, type InboxTask } from '@/features/alerts/reminders';
import { markSeen } from '@/features/alerts/unread';

/**
 * F40 Notifications: alerts (newest 30) and tasks (late up to 3 days and the next 7 days); a task
 * opens its crop. Cost: 1 alerts query + the running-crop reads; no listeners.
 */
export default function InboxScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [data, setData] = useState<{ alerts: InboxAlert[]; tasks: InboxTask[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      setFailed(false);
      void (async () => {
        try {
          const farmerId = await currentFarmerId(user);
          if (!farmerId) throw new Error('no farmer');
          const { bundle } = await loadContent();
          const [alerts, crops] = await Promise.all([loadAlerts(farmerId).catch(() => []), loadReminderCrops(farmerId, bundle, lang)]);
          setData({ alerts, tasks: inboxTasks(crops, istToday()) });
          void markSeen(alerts.map((a) => a.id));
        } catch {
          setFailed(true);
        }
      })();
      // Only a new sign-in or language should reload; the user object changes on token refresh.
    }, [uid, lang]),
  );

  const today = istToday();
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="inbox" contentContainerClassName="gap-5 p-4 pb-12">
        <AppText variant="headline">{t('alerts.inboxTitle')}</AppText>
        {failed ? (
          <AppText tone="danger" testID="inbox-failed">
            {t('alerts.loadFailed')}
          </AppText>
        ) : !data ? (
          <Skeleton />
        ) : (
          <>
            <AppText variant="title">{t('alerts.tasksTitle')}</AppText>
            {data.tasks.length ? (
              data.tasks.map((x) => {
                const line = t('alerts.taskLine', { crop: x.cropName, task: localName(x.task.title, chain) });
                const when = x.due === today ? t('crop.dueToday') : x.due < today ? t('crop.overdue', { date: x.due }) : t('crop.due', { date: x.due });
                const id = `inbox-task-${x.planId}-${x.task.id}`;
                return (
                  <Card key={id} testID={id} title={line} speak={`${line}. ${when}`}>
                    <Badge tone={x.due < today ? 'danger' : 'todo'} icon="calendar" label={when} />
                    <BigButton
                      testID={`${id}-open`}
                      label={t('alerts.open')}
                      icon="sprout"
                      variant="secondary"
                      onPress={() => router.push({ pathname: '/crop/[planId]', params: { planId: x.planId } })}
                    />
                  </Card>
                );
              })
            ) : (
              <AppText tone="muted" testID="inbox-no-tasks">
                {t('alerts.noTasks')}
              </AppText>
            )}

            <AppText variant="title">{t('alerts.alertsTitle')}</AppText>
            {data.alerts.length ? (
              data.alerts.map((a) => {
                const title = localName(a.title, chain);
                const body = localName(a.body, chain);
                return (
                  <Card key={a.id} testID={`inbox-alert-${a.id}`} title={title} speak={`${title}. ${body}`}>
                    {a.read ? null : <Badge tone="weather" icon="bell-ring-outline" label={t('alerts.unread')} />}
                    <AppText>{body}</AppText>
                  </Card>
                );
              })
            ) : (
              <AppText tone="muted" testID="inbox-no-alerts">
                {t('alerts.noAlerts')}
              </AppText>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
