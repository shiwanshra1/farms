import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, Badge, Card, EmptyState, PressScale } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadMyBookings, type MyBooking } from '@/features/bookings/api';
import { isOpen } from '@/features/bookings/bookings';

/** A27 My bookings: the 20 newest (1 read each), no listener; tap one for its live status. */
export default function MyBookingsScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [list, setList] = useState<MyBooking[] | null>(null);
  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setList(id ? await loadMyBookings(id).catch(() => []) : []);
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="bookings" contentContainerClassName="gap-3 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {t('book.mine')}
        </AppText>
        {list && list.length === 0 ? <EmptyState testID="bookings-empty" icon="clipboard-text-outline" title={t('book.mineEmpty')} /> : null}
        {(list ?? []).map((b) => (
          <PressScale key={b.id} testID={`bookings-${b.id}`} accessibilityRole="button" onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}>
            <Card title={t(`book.title.${b.service}`)} speak={`${t(`book.title.${b.service}`)}. ${t(`book.status.${b.status}`)}`}>
              <AppText tone="muted">
                {t(`book.work_types.${b.workType}`, { defaultValue: b.workType })} · {b.date.slice(5).split('-').reverse().join('/')}
              </AppText>
              <Badge label={t(`book.status.${b.status}`)} tone={isOpen(b.status) ? 'todo' : 'neutral'} />
            </Card>
          </PressScale>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
