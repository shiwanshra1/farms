import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Purpose } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, SwitchRow, type IconName } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId, writeConsent } from '@/features/auth/api';
import { draftConsent, noticeFor, noticeMeta, NOTICE_VERSION } from '@/features/onboarding/consent';
import { loadSignUpAs, markConsented, savePending, type SignUpChoice } from '@/features/onboarding/storage';

const OPTIONAL: { purpose: Purpose; key: string; icon: IconName }[] = [
  { purpose: 'whatsapp_alerts', key: 'onboarding.purposeWhatsapp', icon: 'whatsapp' },
  { purpose: 'research_pseudonymised', key: 'onboarding.purposeResearch', icon: 'chart-line' },
  { purpose: 'offers', key: 'onboarding.purposeOffers', icon: 'tag-outline' },
];

/**
 * F02: short notice with audio, Read in full, core purpose (always on, needed), optional purposes
 * OFF until turned on, I agree. The record is written after sign-in (or now, if signed in).
 */
export default function ConsentScreen() {
  const { lang, t } = useT();
  const session = useSession();
  const notice = noticeFor(lang);
  const [optional, setOptional] = useState<Purpose[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [as, setAs] = useState<SignUpChoice | null>(null);
  useEffect(() => {
    void loadSignUpAs().then(setAs);
  }, []);

  const toggle = (p: Purpose, on: boolean) => setOptional((cur) => (on ? [...cur, p] : cur.filter((x) => x !== p)));

  async function agree() {
    const draft = draftConsent(optional, lang, new Date());
    setSaving(true);
    setFailed(false);
    try {
      if (session.status === 'signedIn') {
        // Re-consent (new notice version, or a new device): write it straight away.
        const farmerId = await currentFarmerId(session.user);
        if (!farmerId) throw new Error('no farmerId');
        await writeConsent(farmerId, draft);
        await markConsented(session.user.uid);
        router.replace('/');
      } else {
        await savePending(draft);
        router.push('/onboarding/sign-in');
      }
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="consent" contentContainerClassName="gap-4 p-4 pb-12">
        <Card title={t('onboarding.privacyTitle')} speak={`${t('onboarding.privacyTitle')}. ${notice.summary}`} testID="notice-card">
          <AppText lang={notice.lang}>{notice.summary}</AppText>
          <AppText variant="caption" tone="muted">
            {t('start.noticeVersion', { version: NOTICE_VERSION, date: noticeMeta.effectiveDate })}
          </AppText>
          <BigButton testID="read-full" label={t('onboarding.readFull')} icon="file-document-outline" variant="secondary" onPress={() => router.push('/onboarding/notice')} />
        </Card>

        {/* A39: what a buyer or worker login keeps, and a way back to "Who are you?". */}
        {session.status !== 'signedIn' && as ? (
          <Card title={t(`role.${as}`)} speak={as === 'farmer' ? t(`role.${as}`) : `${t(`role.${as}`)}. ${t(`role.${as}Notice`)}`} testID="consent-role">
            {as !== 'farmer' ? <AppText testID="consent-role-notice">{t(`role.${as}Notice`)}</AppText> : null}
            <BigButton testID="consent-change-role" label={t('role.change')} icon="account-switch-outline" variant="secondary" onPress={() => router.replace('/onboarding/role')} />
          </Card>
        ) : null}

        <View className="gap-3">
          <SwitchRow testID="purpose-core" icon="sprout" label={t('onboarding.purposeCore')} value locked />
          {OPTIONAL.map(({ purpose, key, icon }) => (
            <SwitchRow
              key={purpose}
              testID={`purpose-${purpose}`}
              icon={icon}
              label={t(key)}
              note={`${t('onboarding.optional')} · ${t('start.optionalOff')}`}
              value={optional.includes(purpose)}
              onChange={(on) => toggle(purpose, on)}
            />
          ))}
        </View>

        {failed ? (
          <AppText tone="danger" testID="consent-error">
            {t('start.signInFailed')}
          </AppText>
        ) : null}
        <BigButton testID="agree" label={t('onboarding.agree')} icon="check-bold" onPress={() => void agree()} loading={saving} />
      </ScrollView>
    </SafeAreaView>
  );
}
