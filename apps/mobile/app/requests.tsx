import { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadMyRequests, type MyRequest } from '@/features/requests/api';

const TONE = { sent: 'todo', in_progress: 'weather', done: 'success', closed: 'weather' } as const;
const ICON = { sent: 'send-check', in_progress: 'progress-clock', done: 'check-circle', closed: 'close-circle-outline' } as const;

/** F36 My requests: newest 20 service requests with their status. Cost: 1 read per request shown. */
export default function MyRequestsScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [list, setList] = useState<MyRequest[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setFailed(false);
    try {
      const id = await currentFarmerId(user);
      setList(id ? await loadMyRequests(id) : []);
    } catch {
      setFailed(true);
    }
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="requests" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('myRequests.title')}</AppText>
        {failed ? (
          <>
            <AppText tone="danger">{t('myRequests.failed')}</AppText>
            <BigButton testID="requests-retry" label={t('myRequests.retry')} icon="refresh" onPress={() => void load()} />
          </>
        ) : !list ? (
          <Skeleton />
        ) : list.length ? (
          list.map((r) => {
            const name = t(`request.types.${r.type}`);
            const status = t(`myRequests.status.${r.status}`);
            const date = r.createdAt ? t('myRequests.sentOn', { date: r.createdAt.toISOString().slice(0, 10) }) : '';
            return (
              <Card key={r.id} testID={`request-${r.id}`} title={name} speak={[name, status, date].filter(Boolean).join('. ')}>
                <Badge testID={`request-${r.id}-status`} tone={TONE[r.status]} icon={ICON[r.status]} label={status} />
                {date ? <AppText tone="muted">{date}</AppText> : null}
              </Card>
            );
          })
        ) : (
          <EmptyState testID="requests-none" icon="clipboard-text-outline" title={t('myRequests.title')} body={t('myRequests.none')} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
