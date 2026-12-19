import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { groupIndian, partnerEarnings, type BookingOffer } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import {
  AppText,
  Badge,
  BigButton,
  Card,
  ChoiceRow,
  EmptyState,
  PressScale,
  Skeleton,
  StatTile,
  SwitchRow,
} from '@/components';
import { useSession } from '@/features/auth/session';
import { currentPartnerId } from '@/features/auth/api';
import {
  acceptJob,
  loadMyJobs,
  loadOffers,
  loadPartner,
  PartnerApiError,
  setAvailable,
  type MyJob,
  type MyPartner,
} from '@/features/partner/api';
import { minutesLeft } from '@/features/partner/partner';
import { WorkerAccount } from '@/features/buyer/WorkerAccount';
import { RoleSwitcher } from '@/features/roles/RoleSwitcher';

type Tab = 'jobs' | 'mine' | 'earnings';

/**
 * A28 Partner mode (§10.2), in the same app. Not a partner yet: Become a partner, or the pending
 * note. A verified partner: the availability switch, then Jobs (offers from the Worker, Accept /
 * Not now), My jobs and Earnings. Cost: 1 read (my partner doc), the offers call, my jobs (≤ 50
 * reads, on open and refresh). No listener.
 */
export default function PartnerScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [pid, setPid] = useState<string | null | undefined>(undefined);
  const [me, setMe] = useState<MyPartner | null>(null);
  const [tab, setTab] = useState<Tab>('jobs');
  const [offers, setOffers] = useState<BookingOffer[] | null>(null);
  const [jobs, setJobs] = useState<MyJob[] | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [msg, setMsg] = useState<'taken' | 'failed' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      let id = await currentPartnerId(user).catch(() => null);
      // Just verified by staff: the claim arrives with a fresh token.
      if (!id) id = await currentPartnerId(user, true).catch(() => null);
      setPid(id);
      setMe(await loadPartner(id ?? user.uid).catch(() => null));
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  const refresh = useCallback(async () => {
    if (!pid) return;
    setMsg(null);
    const [o, j] = await Promise.all([
      loadOffers().catch(() => null),
      loadMyJobs(pid).catch(() => null),
    ]);
    setOffers(o ?? []);
    setJobs(j ?? []);
  }, [pid]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  if (pid === undefined) {
    return (
      <SafeAreaView className="flex-1 bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }

  if (!pid || !me || me.status !== 'active') {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <ScrollView testID="partner-join" contentContainerClassName="gap-4 p-4 pb-12">
          <AppText variant="headline" accessibilityRole="header">
            {t('partner.title')}
          </AppText>
          {me?.status === 'pending' ? (
            <Card
              title={t('partner.pending')}
              speak={`${t('partner.pending')}. ${t('partner.pendingBody')}`}
              testID="partner-pending"
            >
              <AppText>{t('partner.pendingBody')}</AppText>
            </Card>
          ) : me?.status === 'suspended' ? (
            <Card
              title={t('partner.title')}
              speak={t('partner.suspended')}
              testID="partner-suspended"
            >
              <AppText>{t('partner.suspended')}</AppText>
            </Card>
          ) : (
            <Card
              title={t('partner.become')}
              speak={`${t('partner.become')}. ${t('partner.intro')}`}
            >
              <AppText>{t('partner.intro')}</AppText>
              <BigButton
                testID="partner-become"
                label={t('partner.become')}
                icon="handshake-outline"
                onPress={() => router.push('/partner/apply')}
              />
            </Card>
          )}
          <RoleSwitcher />
          <WorkerAccount />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const flip = async (on: boolean) => {
    setMe((m) => (m ? { ...m, available: on } : m));
    await setAvailable(pid, on).catch(() => setMe((m) => (m ? { ...m, available: !on } : m)));
  };
  const accept = async (id: string) => {
    setBusy(id);
    setMsg(null);
    try {
      await acceptJob(id);
      router.push({ pathname: '/partner/job/[id]', params: { id } });
      void refresh();
    } catch (e) {
      setMsg(e instanceof PartnerApiError && e.code === 'taken' ? 'taken' : 'failed');
      setHidden((h) => (e instanceof PartnerApiError && e.code === 'taken' ? [...h, id] : h));
    } finally {
      setBusy(null);
    }
  };
  const earn = partnerEarnings(jobs ?? []);
  const shown = (offers ?? []).filter((o) => !hidden.includes(o.id));
  const day = (d: string) => d.slice(5).split('-').reverse().join('/');

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="partner" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {t('partner.title')}
        </AppText>
        <SwitchRow
          testID="partner-available"
          icon="account-check-outline"
          label={t('partner.available')}
          note={me.available ? t('partner.availableOn') : t('partner.availableOff')}
          value={me.available}
          onChange={(on) => void flip(on)}
        />
        <View className="flex-row gap-2">
          {(['jobs', 'mine', 'earnings'] as const).map((k) => (
            <View key={k} className="flex-1">
              <ChoiceRow
                testID={`partner-tab-${k}`}
                label={t(`partner.tabs.${k}`)}
                selected={tab === k}
                onPress={() => setTab(k)}
              />
            </View>
          ))}
        </View>
        {msg ? (
          <AppText tone="danger" testID="partner-msg" accessibilityLiveRegion="polite">
            {t(`partner.${msg}`)}
          </AppText>
        ) : null}

        {tab === 'jobs' ? (
          <>
            {offers && shown.length === 0 ? (
              <EmptyState
                testID="partner-no-offers"
                icon="bell-sleep-outline"
                title={t('partner.noOffers')}
              />
            ) : null}
            {shown.map((o) => {
              const left = minutesLeft(o.roundEndsAt, new Date());
              const qty = o.quantity?.workers
                ? t('partner.workers', { n: o.quantity.workers })
                : o.quantity?.acres
                  ? t('partner.acres', { n: o.quantity.acres })
                  : o.quantity?.hours
                    ? t('partner.hours', { n: o.quantity.hours })
                    : null;
              const line = t('partner.offerLine', {
                work: t(`book.work_types.${o.workType}`, { defaultValue: o.workType }),
                date: day(o.date),
                slot: t(`book.slots.${o.slot}`),
              });
              return (
                <Card
                  key={o.id}
                  testID={`partner-offer-${o.id}`}
                  title={t(`book.title.${o.service}`)}
                  speak={`${t(`book.title.${o.service}`)}. ${line}. ${t('partner.distance', { km: o.distanceKm })}`}
                >
                  <AppText weight="bold">{line}</AppText>
                  {qty ? <AppText>{qty}</AppText> : null}
                  <AppText tone="muted">{t('partner.distance', { km: o.distanceKm })}</AppText>
                  {o.estimate ? (
                    <AppText>
                      {t('partner.pay', {
                        min: groupIndian(o.estimate.minRs),
                        max: groupIndian(o.estimate.maxRs),
                      })}
                    </AppText>
                  ) : null}
                  {left ? <Badge label={t('partner.answerIn', { min: left })} tone="todo" /> : null}
                  <BigButton
                    testID={`partner-accept-${o.id}`}
                    label={t('partner.accept')}
                    icon="check-circle-outline"
                    loading={busy === o.id}
                    disabled={!!busy}
                    onPress={() => void accept(o.id)}
                  />
                  <BigButton
                    testID={`partner-decline-${o.id}`}
                    label={t('partner.decline')}
                    icon="close"
                    variant="secondary"
                    onPress={() => setHidden((h) => [...h, o.id])}
                  />
                </Card>
              );
            })}
            <BigButton
              testID="partner-refresh"
              label={t('partner.refresh')}
              icon="refresh"
              variant="secondary"
              onPress={() => void refresh()}
            />
          </>
        ) : null}

        {tab === 'mine' ? (
          <>
            {jobs && jobs.length === 0 ? (
              <EmptyState
                testID="partner-no-jobs"
                icon="clipboard-text-outline"
                title={t('partner.noJobs')}
              />
            ) : null}
            {(jobs ?? []).map((j) => (
              <PressScale
                key={j.id}
                testID={`partner-job-${j.id}`}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/partner/job/[id]', params: { id: j.id } })}
              >
                <Card
                  title={t(`book.title.${j.service}`)}
                  speak={`${t(`book.title.${j.service}`)}. ${t(`book.status.${j.status}`)}`}
                >
                  <AppText tone="muted">
                    {t('partner.offerLine', {
                      work: t(`book.work_types.${j.workType}`, { defaultValue: j.workType }),
                      date: day(j.date),
                      slot: t(`book.slots.${j.slot}`),
                    })}
                  </AppText>
                  <Badge
                    label={t(`book.status.${j.status}`)}
                    tone={
                      ['done', 'paid', 'rated', 'cancelled'].includes(j.status) ? 'neutral' : 'todo'
                    }
                  />
                </Card>
              </PressScale>
            ))}
          </>
        ) : null}

        {tab === 'earnings' ? (
          <Card
            testID="partner-earnings"
            title={t('partner.tabs.earnings')}
            speak={`${t('partner.net')}: ₹${groupIndian(earn.netRs)}`}
          >
            <View className="flex-row flex-wrap gap-2">
              <StatTile
                testID="partner-earn-jobs"
                label={t('partner.earningsJobs')}
                value={String(earn.jobs)}
              />
              <StatTile
                testID="partner-earn-gross"
                label={t('partner.gross')}
                value={`₹${groupIndian(earn.grossRs)}`}
              />
              <StatTile
                testID="partner-earn-fee"
                label={t('partner.fee')}
                value={`₹${groupIndian(earn.feeRs)}`}
              />
              <StatTile
                testID="partner-earn-net"
                label={t('partner.net')}
                value={`₹${groupIndian(earn.netRs)}`}
              />
            </View>
            {me.feesDueRs ? (
              <AppText testID="partner-fees-due">
                {t('partner.feesDue', { fee: groupIndian(me.feesDueRs) })}
              </AppText>
            ) : null}
            <AppText tone="muted">{t('partner.feesNote')}</AppText>
          </Card>
        ) : null}
        <RoleSwitcher />
        <WorkerAccount />
      </ScrollView>
    </SafeAreaView>
  );
}
