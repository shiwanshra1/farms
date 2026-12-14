import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Purpose } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, HoldToConfirm, Skeleton, SwitchRow, type IconName } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { currentPurposes, loadDetails, setPurposes } from '@/features/me/api';
import { NOTICE_VERSION, noticeMeta } from '@/features/onboarding/consent';

const OPTIONAL: { purpose: Purpose; key: string; icon: IconName }[] = [
  { purpose: 'whatsapp_alerts', key: 'onboarding.purposeWhatsapp', icon: 'whatsapp' },
  { purpose: 'research_pseudonymised', key: 'onboarding.purposeResearch', icon: 'chart-line' },
  { purpose: 'offers', key: 'onboarding.purposeOffers', icon: 'tag-outline' },
];
const HOLD = ['name', 'place', 'contact', 'farm', 'crops', 'requests', 'consents'] as const;

/**
 * F37 My data and privacy (minimal, PRD §6.6): what we hold, consent switches (each change is a new
 * consent record; off = withdrawn), the notice, and Download / Delete / Complaint, sent as privacy
 * service requests through the email route. Cost: 2 reads; 1–2 writes per switch.
 */
export default function PrivacyScreen() {
  const { lang, t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [purposes, setOn] = useState<Purpose[] | null>(null);
  const [channels, setChannels] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      if (!id) return;
      setFarmerId(id);
      const [p, d] = await Promise.all([currentPurposes(id), loadDetails(id)]);
      setOn(p);
      setChannels(d.channels);
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  async function toggle(p: Purpose, on: boolean) {
    if (!farmerId || !purposes || saving) return;
    const before = purposes;
    const optionalOn = OPTIONAL.map((o) => o.purpose).filter((x) => (x === p ? on : before.includes(x)));
    setOn(['core', ...optionalOn]);
    setSaving(true);
    setFailed(false);
    try {
      setChannels(await setPurposes(farmerId, optionalOn, lang, channels));
    } catch {
      setOn(before);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  const ask = (type: string) => router.push({ pathname: '/message', params: { type } });

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="privacy" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('privacy.title')}</AppText>
        <Card title={t('privacy.holdTitle')} speak={[t('privacy.holdTitle'), ...HOLD.map((h) => t(`privacy.hold.${h}`))].join('. ')} testID="privacy-hold">
          {HOLD.map((h) => (
            <AppText key={h}>{`• ${t(`privacy.hold.${h}`)}`}</AppText>
          ))}
          <AppText tone="muted">{t('privacy.where')}</AppText>
        </Card>
        <Card title={t('privacy.choicesTitle')} speak={`${t('privacy.choicesTitle')}. ${t('privacy.choicesHint')}`}>
          <AppText tone="muted">{t('privacy.choicesHint')}</AppText>
          {!purposes ? (
            <Skeleton />
          ) : (
            <View className="gap-2">
              <SwitchRow testID="privacy-core" icon="sprout" label={t('onboarding.purposeCore')} value locked />
              {OPTIONAL.map(({ purpose, key, icon }) => (
                <SwitchRow
                  key={purpose}
                  testID={`privacy-${purpose}`}
                  icon={icon}
                  label={t(key)}
                  value={purposes.includes(purpose)}
                  onChange={(on) => void toggle(purpose, on)}
                />
              ))}
            </View>
          )}
          {failed ? (
            <AppText testID="privacy-failed" tone="danger">
              {t('privacy.saveFailed')}
            </AppText>
          ) : null}
        </Card>
        <Card title={t('privacy.noticeTitle')} speak={t('start.noticeVersion', { version: NOTICE_VERSION, date: noticeMeta.effectiveDate })}>
          <AppText tone="muted">{t('start.noticeVersion', { version: NOTICE_VERSION, date: noticeMeta.effectiveDate })}</AppText>
          <BigButton testID="privacy-notice" label={t('privacy.readNotice')} icon="file-document-outline" variant="secondary" onPress={() => router.push('/onboarding/notice')} />
        </Card>
        <AppText tone="muted">{t('privacy.requestsHint')}</AppText>
        <BigButton testID="privacy-download" label={t('privacy.download')} icon="download" variant="secondary" onPress={() => ask('privacy_access')} />
        {/* Asking to delete everything is held for 1.5 s, so it never happens by a stray tap. */}
        <HoldToConfirm testID="privacy-delete" label={t('privacy.delete')} holdLabel={t('privacy.deleteHold')} icon="account-remove-outline" onConfirm={() => ask('privacy_erasure')} />
        <BigButton testID="privacy-complaint" label={t('privacy.complaint')} icon="alert-octagon-outline" variant="secondary" onPress={() => ask('privacy_grievance')} />
      </ScrollView>
    </SafeAreaView>
  );
}
