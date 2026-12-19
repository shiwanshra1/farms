import { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { ContentBundle } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { istToday } from '@/features/plan/plan';
import { farmerPlace } from '@/features/profile/api';
import { useHome } from '@/features/today/api';
import { deadlinesOf, schemesFor, schemesFromRaw, seasonsOf, type SchemeEntry } from '@/features/schemes/schemes';

/**
 * F35 Insurance (Phase 1): insurance schemes for the farmer's state with the seasonal enrolment
 * last dates (marked for the seasons of their running crops), what to do after a loss, and
 * Help me enrol / Help me claim (F25). A35: My policies opens "Add my policy". Cost: as F34, plus the shared
 * home listener for the crops.
 */
export default function InsuranceScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [data, setData] = useState<{ list: SchemeEntry[]; bundle: ContentBundle } | null>(null);
  const { home } = useHome(farmerId);
  const today = istToday();

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setFarmerId(id);
      const [{ raw, bundle }, place] = await Promise.all([loadContent(), id ? farmerPlace(id).catch(() => ({ stateId: null, districtId: null })) : Promise.resolve({ stateId: null, districtId: null })]);
      setData({ list: schemesFor(schemesFromRaw(raw), place.stateId).filter((s) => s.kind === 'insurance'), bundle });
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  const mySeasons = data ? seasonsOf(data.bundle, home?.crops ?? []) : new Set<never>();
  const help = (type: 'insurance_help', refId: string) => router.push({ pathname: '/request', params: { type, refId } });

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="insurance" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('insurance.title')}</AppText>
        <BigButton testID="insurance-policies" label={t('policies.open')} icon="shield-check-outline" variant="secondary" onPress={() => router.push('/policies')} />
        {!data ? (
          <Skeleton />
        ) : data.list.length ? (
          data.list.map((s) => {
            const name = localName(s.name, chain);
            const deadlines = deadlinesOf(s, today, mySeasons);
            const lines = deadlines.map((d) => {
              const status = d.daysLeft < 0 ? t('insurance.closed') : d.daysLeft === 0 ? t('insurance.today') : t('insurance.daysLeft', { count: d.daysLeft });
              return { d, text: `${t(`insurance.${d.season}`)}: ${t('insurance.lastDate', { date: d.date })}`, status };
            });
            return (
              <View key={s.id} className="gap-4">
                <Card testID={`insurance-${s.id}`} title={name} speak={[name, localName(s.summary, chain), ...lines.map((l) => `${l.text}, ${l.status}`)].join('. ')}>
                  <AppText>{localName(s.summary, chain)}</AppText>
                  {lines.length ? (
                    <View className="gap-2">
                      <AppText variant="caption" tone="muted">
                        {t('insurance.deadlinesTitle')}
                      </AppText>
                      {lines.map(({ d, text, status }) => (
                        <View key={d.season} testID={`insurance-${s.id}-${d.season}`} className="gap-1 rounded-lg bg-background p-3">
                          <AppText weight="medium">{text}</AppText>
                          <View className="flex-row flex-wrap gap-2">
                            <Badge tone={d.daysLeft < 0 ? 'weather' : d.daysLeft <= 14 ? 'danger' : 'todo'} icon={d.daysLeft < 0 ? 'lock-outline' : 'calendar-clock'} label={status} />
                            {d.mine ? <Badge testID={`insurance-${s.id}-${d.season}-mine`} tone="success" icon="sprout" label={t('insurance.yours')} /> : null}
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  <BigButton testID={`insurance-${s.id}-enrol`} label={t('insurance.enrol')} icon="shield-check" onPress={() => help('insurance_help', s.id)} />
                  {s.officialUrl ? (
                    <BigButton testID={`insurance-${s.id}-link`} label={t('schemes.official')} icon="open-in-new" variant="secondary" onPress={() => void Linking.openURL(s.officialUrl!)} />
                  ) : null}
                </Card>
                <Card testID={`insurance-${s.id}-claim-card`} title={t('insurance.claimTitle')} speak={`${t('insurance.claimTitle')}. ${t('insurance.claimSteps')}`}>
                  <AppText>{t('insurance.claimSteps')}</AppText>
                  <BigButton testID={`insurance-${s.id}-claim`} label={t('insurance.claim')} icon="file-document-edit-outline" variant="secondary" onPress={() => help('insurance_help', s.id)} />
                </Card>
              </View>
            );
          })
        ) : (
          <EmptyState testID="insurance-none" icon="shield-off-outline" title={t('insurance.title')} body={t('insurance.none')} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
