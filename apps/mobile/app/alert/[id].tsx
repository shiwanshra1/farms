import { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { ContentBundle, FarmerAlert } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { loadAlert, markAlert, rememberActed, useHome } from '@/features/today/api';
import { alertAdvice } from '@/features/today/playbook';
import { THREAT_ICON } from '@/features/today/today';

/** The team's phone for "Call us" (set by the founder in .env; the button hides without it). */
const TEAM_PHONE = process.env.EXPO_PUBLIC_TEAM_PHONE ?? '';

/**
 * F11 Alert detail: threat, dates, crops at risk and the playbook steps. Cost: 1 alert read; the
 * home doc is already live from Today (shared listener), content from the cached bundle.
 */
export default function AlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [data, setData] = useState<{ alert: FarmerAlert | null; bundle: ContentBundle } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { home } = useHome(farmerId);

  useEffect(() => {
    if (!user || !id) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      setFarmerId(fid);
      const [{ bundle }, alert] = await Promise.all([loadContent(), fid ? loadAlert(fid, id).catch(() => null) : Promise.resolve(null)]);
      setData({ alert, bundle });
    })();
    // Only a new sign-in or alert should reload; the user object changes on token refresh.
  }, [uid, id]);

  const act = async (action: 'done' | 'book' | 'call') => {
    if (!farmerId || !id) return;
    markAlert(farmerId, id, action).catch(() => undefined);
    if (action === 'done') {
      await rememberActed(id);
      setNote(t('alertDetail.thanks'));
    }
    if (action === 'book') router.push({ pathname: '/request', params: { type: 'expert_visit' } });
    if (action === 'call' && TEAM_PHONE) void Linking.openURL(`tel:${TEAM_PHONE}`);
  };

  if (!data) {
    return (
      <SafeAreaView className="flex-1 bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }
  const a = data.alert;
  if (!a) {
    return (
      <SafeAreaView className="flex-1 bg-background p-4">
        <AppText testID="alert-missing">{t('alertDetail.notFound')}</AppText>
      </SafeAreaView>
    );
  }
  const title = localName(a.title, chain);
  const body = localName(a.body, chain);
  const { steps, atRisk } = alertAdvice(data.bundle, a.threat, home?.crops ?? []);
  const cropNames = atRisk.map((c) => {
    const crop = data.bundle.crops.find((x) => x.id === c.cropId);
    return crop ? localName(crop.name, chain) : c.cropId;
  });
  const stepTexts = steps.map((s) => localName(s, chain));

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="alert" contentContainerClassName="gap-5 p-4 pb-12">
        <Card testID="alert-head" title={title} speak={[title, body, ...stepTexts].join('. ')}>
          {a.threat ? <Badge testID="alert-threat" tone="danger" icon={THREAT_ICON[a.threat]} label={t(`weather.threat.${a.threat}`)} /> : null}
          <AppText>{body}</AppText>
        </Card>
        {cropNames.length ? (
          <Card testID="alert-crops" title={t('alertDetail.cropsTitle')} speak={`${t('alertDetail.cropsTitle')}: ${cropNames.join(', ')}`}>
            <AppText>{cropNames.join(', ')}</AppText>
          </Card>
        ) : null}
        <Card testID="alert-steps" title={t('alertDetail.stepsTitle')} speak={[t('alertDetail.stepsTitle'), ...(stepTexts.length ? stepTexts : [t('alertDetail.noSteps')])].join('. ')}>
          {stepTexts.length ? (
            stepTexts.map((s, i) => (
              <View key={i} className="flex-row gap-2">
                <AppText weight="bold">{`${i + 1}.`}</AppText>
                <AppText className="flex-1">{s}</AppText>
              </View>
            ))
          ) : (
            <AppText tone="muted">{t('alertDetail.noSteps')}</AppText>
          )}
        </Card>
        {note ? (
          <AppText testID="alert-note" tone="success">
            {note}
          </AppText>
        ) : null}
        <BigButton testID="alert-done" label={t('alertDetail.did')} icon="check" onPress={() => void act('done')} />
        <BigButton testID="alert-book" label={t('alertDetail.book')} icon="account-hard-hat" variant="secondary" onPress={() => void act('book')} />
        {TEAM_PHONE ? <BigButton testID="alert-call" label={t('alertDetail.call')} icon="phone" variant="secondary" onPress={() => void act('call')} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
